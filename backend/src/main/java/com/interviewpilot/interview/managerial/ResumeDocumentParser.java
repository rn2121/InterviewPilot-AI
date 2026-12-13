package com.interviewpilot.interview.managerial;

import com.interviewpilot.config.AppProperties;
import com.interviewpilot.exception.ApiException;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Locale;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.encryption.InvalidPasswordException;
import org.apache.pdfbox.text.PDFTextStripper;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import org.w3c.dom.Document;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;

/**
 * Real PDF and DOCX resume validator and text extractor.
 *
 * Security & Integrity Guarantees:
 * - Validates file extension, size limit (<= 5 MB), and binary magic bytes (never trusts MIME alone).
 * - Uses Apache PDFBox 3.x to extract real PDF text and detect password-protected or corrupted PDFs.
 * - Uses hardened ZIP + XXE-disabled XML parsing for DOCX (`word/document.xml`) with zip-bomb cap
 *   and explicit OLE2 encrypted-DOCX header detection.
 * - Rejects empty, unreadable, or scanned image-only documents with < 40 readable characters.
 */
@Service
public class ResumeDocumentParser {

    private static final int MIN_EXTRACTED_CHARS = 40;
    private static final int MAX_DOCX_UNCOMPRESSED_BYTES = 10 * 1024 * 1024; // 10 MB zip-bomb cap
    private static final int MAX_DOCX_ENTRIES = 200;

    public record ParsedResumeDocument(
            String sanitizedFilename,
            String extension,
            String canonicalContentType,
            byte[] rawBytes,
            String sha256Hash,
            String extractedText
    ) {}

    private final AppProperties properties;

    public ResumeDocumentParser(AppProperties properties) {
        this.properties = properties;
    }

    public ParsedResumeDocument validateAndExtract(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw ApiException.badRequest("Please select a resume file (PDF or DOCX) to upload.");
        }
        long maxBytes = properties.getStorage().getMaxUploadBytes();
        if (file.getSize() > maxBytes) {
            throw ApiException.badRequest("Resume file exceeds the maximum allowed size of 5 MB.");
        }

        String originalName = sanitizeFilename(file.getOriginalFilename());
        String lowerName = originalName.toLowerCase(Locale.ROOT);
        String ext;
        String canonicalMime;
        if (lowerName.endsWith(".pdf")) {
            ext = ".pdf";
            canonicalMime = "application/pdf";
        } else if (lowerName.endsWith(".docx")) {
            ext = ".docx";
            canonicalMime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
        } else {
            throw ApiException.badRequest("Unsupported file format. Please upload your resume as a PDF or DOCX file.");
        }

        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException ex) {
            throw ApiException.badRequest("Unable to read the uploaded resume file. Please try again.");
        }
        if (bytes.length == 0) {
            throw ApiException.badRequest("The uploaded resume file is empty.");
        }
        if (bytes.length > maxBytes) {
            throw ApiException.badRequest("Resume file exceeds the maximum allowed size of 5 MB.");
        }

        String extractedText = ext.equals(".pdf")
                ? extractPdfText(bytes)
                : extractDocxText(bytes);

        String cleaned = normalizeExtractedText(extractedText);
        if (cleaned.replaceAll("\\s+", "").length() < MIN_EXTRACTED_CHARS) {
            throw ApiException.badRequest(
                    "We could not extract enough readable text from this resume. If it is a scanned image PDF or blank file, please upload a text-based PDF or DOCX resume.");
        }

        return new ParsedResumeDocument(
                originalName,
                ext,
                canonicalMime,
                bytes,
                sha256(bytes),
                cleaned
        );
    }

    public String extractTextFromBytes(byte[] bytes, String extension) {
        if (bytes == null || bytes.length == 0) {
            throw ApiException.badRequest("Document content is empty.");
        }
        String norm = extension == null ? "" : extension.trim().toLowerCase(Locale.ROOT);
        String raw = ".pdf".equals(norm) ? extractPdfText(bytes) : extractDocxText(bytes);
        return normalizeExtractedText(raw);
    }

    private String extractPdfText(byte[] bytes) {
        if (bytes.length < 5
                || bytes[0] != '%'
                || bytes[1] != 'P'
                || bytes[2] != 'D'
                || bytes[3] != 'F'
                || bytes[4] != '-') {
            throw ApiException.badRequest("Invalid PDF file. The file signature does not match a valid PDF document.");
        }

        try (PDDocument document = Loader.loadPDF(bytes)) {
            if (document.isEncrypted()) {
                // If opened with empty password, still allow text extraction unless owner/user protection blocked it
                // (actual password-locked PDFs throw InvalidPasswordException before reaching here)
            }
            if (document.getNumberOfPages() == 0) {
                throw ApiException.badRequest("The uploaded PDF contains no pages.");
            }
            PDFTextStripper stripper = new PDFTextStripper();
            stripper.setSortByPosition(true);
            String text = stripper.getText(document);
            return text != null ? text : "";
        } catch (InvalidPasswordException ex) {
            throw ApiException.badRequest(
                    "This PDF resume is password-protected. Please remove the password and upload an unprotected PDF or DOCX file.");
        } catch (ApiException ex) {
            throw ex;
        } catch (Exception ex) {
            throw ApiException.badRequest(
                    "Unable to parse this PDF resume. The file appears to be corrupted or malformed.");
        }
    }

    private String extractDocxText(byte[] bytes) {
        // Detect OLE2 compound document header (encrypted DOCX or legacy .doc)
        if (bytes.length >= 8
                && (bytes[0] & 0xFF) == 0xD0
                && (bytes[1] & 0xFF) == 0xCF
                && (bytes[2] & 0xFF) == 0x11
                && (bytes[3] & 0xFF) == 0xE0) {
            throw ApiException.badRequest(
                    "This DOCX file is password-protected or saved in an unsupported legacy format. Please upload an unprotected DOCX or PDF resume.");
        }

        // Standard OOXML DOCX is a ZIP container starting with PK\x03\x04
        if (bytes.length < 4
                || bytes[0] != 'P'
                || bytes[1] != 'K'
                || bytes[2] != 0x03
                || bytes[3] != 0x04) {
            throw ApiException.badRequest("Invalid DOCX file. The file signature does not match a valid Word DOCX archive.");
        }

        StringBuilder fullText = new StringBuilder();
        boolean foundDocumentXml = false;
        long totalRead = 0;
        int entryCount = 0;

        try (ZipInputStream zis = new ZipInputStream(new ByteArrayInputStream(bytes))) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                entryCount++;
                if (entryCount > MAX_DOCX_ENTRIES) {
                    throw ApiException.badRequest("DOCX archive has too many entries and cannot be processed safely.");
                }
                String name = entry.getName().toLowerCase(Locale.ROOT);
                boolean isBody = name.equals("word/document.xml");
                boolean isHeaderFooter = name.startsWith("word/header") && name.endsWith(".xml")
                        || name.startsWith("word/footer") && name.endsWith(".xml");
                if (isBody || isHeaderFooter) {
                    byte[] xmlBytes = readBoundedEntry(zis, MAX_DOCX_UNCOMPRESSED_BYTES - totalRead);
                    totalRead += xmlBytes.length;
                    if (isBody) {
                        foundDocumentXml = true;
                    }
                    String partText = parseWordXmlText(xmlBytes);
                    if (!partText.isBlank()) {
                        if (fullText.length() > 0) {
                            fullText.append('\n');
                        }
                        fullText.append(partText);
                    }
                }
                zis.closeEntry();
            }
        } catch (ApiException ex) {
            throw ex;
        } catch (Exception ex) {
            throw ApiException.badRequest(
                    "Unable to parse this DOCX resume. The file appears to be corrupted or malformed.");
        }

        if (!foundDocumentXml) {
            throw ApiException.badRequest("Invalid DOCX file: missing Word document content (word/document.xml).");
        }
        return fullText.toString();
    }

    private byte[] readBoundedEntry(InputStream in, long remainingCap) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        int read;
        long total = 0;
        while ((read = in.read(buffer)) != -1) {
            total += read;
            if (total > remainingCap) {
                throw ApiException.badRequest("DOCX file uncompressed content exceeds safety limits.");
            }
            out.write(buffer, 0, read);
        }
        return out.toByteArray();
    }

    private String parseWordXmlText(byte[] xmlBytes) throws Exception {
        DocumentBuilderFactory dbf = DocumentBuilderFactory.newInstance();
        dbf.setNamespaceAware(true);
        dbf.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
        dbf.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        dbf.setFeature("http://xml.org/sax/features/external-general-entities", false);
        dbf.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
        dbf.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD, "");
        dbf.setAttribute(XMLConstants.ACCESS_EXTERNAL_SCHEMA, "");
        dbf.setXIncludeAware(false);
        dbf.setExpandEntityReferences(false);

        Document doc = dbf.newDocumentBuilder().parse(new ByteArrayInputStream(xmlBytes));
        StringBuilder sb = new StringBuilder();
        NodeList paragraphs = doc.getElementsByTagNameNS("*", "p");
        if (paragraphs.getLength() > 0) {
            for (int i = 0; i < paragraphs.getLength(); i++) {
                StringBuilder line = new StringBuilder();
                collectTextNodes(paragraphs.item(i), line);
                String trimmed = line.toString().trim();
                if (!trimmed.isEmpty()) {
                    sb.append(trimmed).append('\n');
                }
            }
        } else {
            collectTextNodes(doc.getDocumentElement(), sb);
        }
        return sb.toString();
    }

    private void collectTextNodes(Node node, StringBuilder out) {
        if (node == null) {
            return;
        }
        String localName = node.getLocalName() != null ? node.getLocalName() : node.getNodeName();
        if ("t".equals(localName)) {
            String text = node.getTextContent();
            if (text != null) {
                out.append(text);
            }
            return;
        }
        if ("tab".equals(localName)) {
            out.append(" ");
            return;
        }
        if ("br".equals(localName)) {
            out.append("\n");
            return;
        }
        NodeList children = node.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            collectTextNodes(children.item(i), out);
        }
    }

    private String normalizeExtractedText(String raw) {
        if (raw == null) {
            return "";
        }
        String normalized = raw
                .replace("\r\n", "\n")
                .replace("\r", "\n")
                .replace('\u00A0', ' ')
                .replaceAll("[ \\t]+", " ");
        StringBuilder sb = new StringBuilder();
        int blankStreak = 0;
        for (String line : normalized.split("\n")) {
            String trimmed = line.trim();
            if (trimmed.isEmpty()) {
                blankStreak++;
                if (blankStreak <= 1) {
                    sb.append('\n');
                }
            } else {
                blankStreak = 0;
                sb.append(trimmed).append('\n');
            }
        }
        return sb.toString().trim();
    }

    private String sanitizeFilename(String name) {
        if (name == null || name.isBlank()) {
            return "resume.pdf";
        }
        String base = name.replace("\\", "/");
        int slash = base.lastIndexOf('/');
        if (slash >= 0) {
            base = base.substring(slash + 1);
        }
        base = base.replaceAll("[^a-zA-Z0-9._\\- ]", "_").trim();
        if (base.length() > 160) {
            base = base.substring(base.length() - 160);
        }
        return base.isBlank() ? "resume.pdf" : base;
    }

    private String sha256(byte[] bytes) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(digest.digest(bytes));
        } catch (Exception ex) {
            throw new IllegalStateException("SHA-256 unavailable", ex);
        }
    }
}
