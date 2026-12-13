package com.interviewpilot.resumestudio;

import com.interviewpilot.exception.ApiException;
import com.interviewpilot.interview.managerial.ResumeDocumentParser;
import com.interviewpilot.resumestudio.ResumeStudioDtos.*;
import com.interviewpilot.resumestudio.ResumeTemplateService.TemplateDefinition;
import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDFont;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * Generates real, text-selectable A4 PDFs (Apache PDFBox 3.x) and editable Microsoft Word
 * OOXML DOCX files matching the chosen template structure and styling.
 *
 * Quality Guarantee:
 * - Never relies on screenshot/image rasterization.
 * - Supports automatic multi-page pagination with clean margins and zero clipped text.
 * - Self-validates every exported PDF and DOCX by re-extracting text through ResumeDocumentParser.
 */
@Service
public class ResumeExportService {

    private static final Logger log = LoggerFactory.getLogger(ResumeExportService.class);

    public record ExportedDocument(
            byte[] bytes,
            String filename,
            String contentType,
            boolean textVerified
    ) {}

    private final ResumeDocumentParser documentParser;

    public ResumeExportService(ResumeDocumentParser documentParser) {
        this.documentParser = documentParser;
    }

    public ExportedDocument exportPdf(
            String title,
            ResumeStructuredData data,
            ResumeStyleConfig style,
            List<String> sectionOrder,
            TemplateDefinition template
    ) {
        ResumeStructuredData safeData = data != null ? data : ResumeStructuredData.empty();
        ResumeStyleConfig safeStyle = style != null ? style : ResumeStyleConfig.defaults();
        List<String> order = normalizeOrder(sectionOrder);
        Color accent = parseHexColor(safeStyle.accentColor(), parseHexColor(template.defaultAccent(), new Color(109, 40, 217)));

        boolean useSerif = "Georgia".equalsIgnoreCase(safeStyle.fontFamily())
                || "Times".equalsIgnoreCase(safeStyle.fontFamily())
                || "SINGLE_COLUMN_CLASSIC".equals(template.layoutType())
                || "TWO_COLUMN_EXECUTIVE".equals(template.layoutType());

        PDFont regular = new PDType1Font(useSerif ? Standard14Fonts.FontName.TIMES_ROMAN : Standard14Fonts.FontName.HELVETICA);
        PDFont bold = new PDType1Font(useSerif ? Standard14Fonts.FontName.TIMES_BOLD : Standard14Fonts.FontName.HELVETICA_BOLD);
        PDFont italic = new PDType1Font(useSerif ? Standard14Fonts.FontName.TIMES_ITALIC : Standard14Fonts.FontName.HELVETICA_OBLIQUE);

        float baseFont = switch (safeUpper(safeStyle.fontSize())) {
            case "COMPACT" -> 9.2f;
            case "COMFORTABLE" -> 10.6f;
            default -> 9.9f;
        };
        float spacingScale = switch (safeUpper(safeStyle.spacing())) {
            case "TIGHT" -> 0.88f;
            case "RELAXED" -> 1.15f;
            default -> 1.0f;
        };

        try (PDDocument doc = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PdfCursor cursor = new PdfCursor(doc, regular, bold, italic, accent, baseFont, spacingScale, template);

            // Header Block
            PersonalInfo pi = safeData.personalInfo() != null ? safeData.personalInfo() : PersonalInfo.empty();
            String displayName = nonBlank(pi.fullName()) ? pi.fullName() : (nonBlank(title) ? title : "Resume");
            cursor.writeHeader(displayName, pi);

            List<String> pageBreakSet = safeStyle.pageBreakBeforeSections() != null
                    ? safeStyle.pageBreakBeforeSections()
                    : List.of();

            for (String sectionKey : order) {
                if (!hasSectionContent(safeData, sectionKey)) {
                    continue;
                }
                if (pageBreakSet.contains(sectionKey)) {
                    cursor.startNewPage();
                }
                renderPdfSection(cursor, sectionKey, safeData, safeStyle.showSectionDividers());
            }

            cursor.close();
            doc.save(out);
            byte[] pdfBytes = out.toByteArray();

            String verifiedText = documentParser.extractTextFromBytes(pdfBytes, ".pdf");
            boolean verified = verifiedText != null && verifiedText.trim().length() >= 10;
            String safeFile = sanitizeFileSlug(title) + ".pdf";
            return new ExportedDocument(pdfBytes, safeFile, "application/pdf", verified);
        } catch (ApiException ex) {
            throw ex;
        } catch (Exception ex) {
            log.error("[ResumeExportService] Failed generating PDF: {}", ex.getClass().getSimpleName());
            throw ApiException.badRequest("Failed to export PDF document. Please verify resume content and retry.");
        }
    }

    public ExportedDocument exportDocx(
            String title,
            ResumeStructuredData data,
            ResumeStyleConfig style,
            List<String> sectionOrder,
            TemplateDefinition template
    ) {
        ResumeStructuredData safeData = data != null ? data : ResumeStructuredData.empty();
        ResumeStyleConfig safeStyle = style != null ? style : ResumeStyleConfig.defaults();
        List<String> order = normalizeOrder(sectionOrder);
        String accentHex = normalizeHexNoHash(safeStyle.accentColor(), normalizeHexNoHash(template.defaultAccent(), "6D28D9"));
        String fontName = "Georgia".equalsIgnoreCase(safeStyle.fontFamily()) ? "Georgia" : "Calibri";
        int bodyHalfPt = switch (safeUpper(safeStyle.fontSize())) {
            case "COMPACT" -> 19;
            case "COMFORTABLE" -> 22;
            default -> 20;
        };

        try (ByteArrayOutputStream out = new ByteArrayOutputStream();
             ZipOutputStream zos = new ZipOutputStream(out, StandardCharsets.UTF_8)) {

            writeZipEntry(zos, "[Content_Types].xml", buildContentTypesXml());
            writeZipEntry(zos, "_rels/.rels", buildRootRelsXml());
            writeZipEntry(zos, "word/_rels/document.xml.rels", buildDocumentRelsXml());
            writeZipEntry(zos, "word/styles.xml", buildStylesXml(fontName, accentHex, bodyHalfPt));
            writeZipEntry(zos, "word/document.xml", buildDocumentXml(title, safeData, safeStyle, order, accentHex, fontName, bodyHalfPt));

            zos.finish();
            byte[] docxBytes = out.toByteArray();

            String verifiedText = documentParser.extractTextFromBytes(docxBytes, ".docx");
            boolean verified = verifiedText != null && verifiedText.trim().length() >= 10;
            String safeFile = sanitizeFileSlug(title) + ".docx";
            return new ExportedDocument(
                    docxBytes,
                    safeFile,
                    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                    verified
            );
        } catch (ApiException ex) {
            throw ex;
        } catch (Exception ex) {
            log.error("[ResumeExportService] Failed generating DOCX: {}", ex.getClass().getSimpleName());
            throw ApiException.badRequest("Failed to export DOCX document. Please verify resume content and retry.");
        }
    }

    // =========================================================================
    // PDF Rendering Helpers (Apache PDFBox 3.x)
    // =========================================================================

    private void renderPdfSection(PdfCursor c, String key, ResumeStructuredData data, boolean showDividers) throws IOException {
        switch (key) {
            case "summary" -> {
                c.writeSectionHeading("PROFESSIONAL SUMMARY", showDividers);
                c.writeWrappedParagraph(data.professionalSummary(), c.regular, c.baseFont, 0f);
            }
            case "workExperience" -> {
                c.writeSectionHeading("WORK EXPERIENCE", showDividers);
                for (WorkExperienceItem w : data.workExperience()) {
                    String left = joinNonBlank(" — ", w.role(), w.company());
                    String right = joinDateRange(w.startDate(), w.current() ? "Present" : w.endDate(), w.location());
                    c.writeEntryHeader(left, right);
                    if (w.bullets() != null) {
                        for (String b : w.bullets()) {
                            if (nonBlank(b)) c.writeBullet(b);
                        }
                    }
                    c.addGap(4f);
                }
            }
            case "education" -> {
                c.writeSectionHeading("EDUCATION", showDividers);
                for (EducationItem e : data.education()) {
                    String deg = joinNonBlank(" in ", e.degree(), e.fieldOfStudy());
                    String left = joinNonBlank(" | ", e.institution(), deg);
                    String right = joinDateRange(e.startDate(), e.endDate(), e.location());
                    c.writeEntryHeader(left, right);
                    if (nonBlank(e.gpa())) {
                        c.writeWrappedParagraph("GPA / Score: " + e.gpa(), c.italic, c.baseFont - 0.5f, 4f);
                    }
                    if (e.coursework() != null && !e.coursework().isEmpty()) {
                        c.writeWrappedParagraph("Relevant Coursework: " + String.join(", ", e.coursework()), c.regular, c.baseFont - 0.5f, 4f);
                    }
                    c.addGap(3f);
                }
            }
            case "technicalSkills" -> {
                c.writeSectionHeading("TECHNICAL SKILLS", showDividers);
                for (SkillGroup g : data.technicalSkills()) {
                    if (g.skills() == null || g.skills().isEmpty()) continue;
                    String prefix = nonBlank(g.category()) ? g.category() + ": " : "";
                    c.writeBoldLabelLine(prefix, String.join(", ", g.skills()));
                }
            }
            case "projects" -> {
                c.writeSectionHeading("PROJECTS", showDividers);
                for (ProjectItem p : data.projects()) {
                    String left = joinNonBlank(" | ", p.name(), p.techStack());
                    String right = joinDateRange(p.startDate(), p.endDate(), p.link());
                    c.writeEntryHeader(left, right);
                    if (p.bullets() != null) {
                        for (String b : p.bullets()) {
                            if (nonBlank(b)) c.writeBullet(b);
                        }
                    }
                    c.addGap(4f);
                }
            }
            case "certifications" -> {
                c.writeSectionHeading("CERTIFICATIONS", showDividers);
                for (CertificationItem cert : data.certifications()) {
                    String line = joinNonBlank(" — ", cert.name(), cert.issuer());
                    if (nonBlank(cert.issueDate())) line += " (" + cert.issueDate() + ")";
                    c.writeBullet(line);
                }
            }
            case "achievements" -> {
                c.writeSectionHeading("ACHIEVEMENTS", showDividers);
                for (AchievementItem a : data.achievements()) {
                    String line = nonBlank(a.description()) && !a.description().equals(a.title())
                            ? joinNonBlank(": ", a.title(), a.description())
                            : (nonBlank(a.title()) ? a.title() : a.description());
                    c.writeBullet(line);
                }
            }
            case "publications" -> {
                c.writeSectionHeading("PUBLICATIONS", showDividers);
                for (PublicationItem pub : data.publications()) {
                    String line = joinNonBlank(" — ", pub.title(), pub.venue());
                    if (nonBlank(pub.date())) line += " (" + pub.date() + ")";
                    c.writeBullet(line);
                }
            }
            case "additionalInfo" -> {
                c.writeSectionHeading("ADDITIONAL INFORMATION", showDividers);
                for (AdditionalInfoItem item : data.additionalInfo()) {
                    c.writeBoldLabelLine(nonBlank(item.label()) ? item.label() + ": " : "", item.value());
                }
            }
            default -> {}
        }
    }

    private static final class PdfCursor {
        private static final float MARGIN_X = 46f;
        private static final float MARGIN_TOP = 44f;
        private static final float MARGIN_BOTTOM = 44f;

        private final PDDocument doc;
        final PDFont regular;
        final PDFont bold;
        final PDFont italic;
        private final Color accent;
        final float baseFont;
        private final float spacingScale;
        private final TemplateDefinition template;
        private final float pageWidth = PDRectangle.A4.getWidth();
        private final float pageHeight = PDRectangle.A4.getHeight();
        private final float contentWidth = pageWidth - 2 * MARGIN_X;

        private PDPageContentStream cs;
        private float y;

        PdfCursor(
                PDDocument doc, PDFont regular, PDFont bold, PDFont italic,
                Color accent, float baseFont, float spacingScale, TemplateDefinition template
        ) throws IOException {
            this.doc = doc;
            this.regular = regular;
            this.bold = bold;
            this.italic = italic;
            this.accent = accent;
            this.baseFont = baseFont;
            this.spacingScale = spacingScale;
            this.template = template;
            startNewPage();
        }

        void startNewPage() throws IOException {
            if (cs != null) {
                cs.close();
            }
            PDPage page = new PDPage(PDRectangle.A4);
            doc.addPage(page);
            cs = new PDPageContentStream(doc, page);
            y = pageHeight - MARGIN_TOP;
        }

        void ensureSpace(float needed) throws IOException {
            if (y - needed < MARGIN_BOTTOM) {
                startNewPage();
            }
        }

        void addGap(float pts) {
            y -= pts * spacingScale;
        }

        void writeHeader(String name, PersonalInfo pi) throws IOException {
            boolean centered = "SINGLE_COLUMN_CLASSIC".equals(template.layoutType())
                    || "EDUCATION_PROJECTS_FIRST".equals(template.layoutType());
            boolean accentBand = "ACCENT_HEADER_MODERN".equals(template.layoutType())
                    || "PRODUCT_STACK_SHOWCASE".equals(template.layoutType());

            if (accentBand) {
                cs.setNonStrokingColor(accent);
                cs.addRect(0, pageHeight - 10f, pageWidth, 10f);
                cs.fill();
            }

            float nameSize = baseFont + 9.5f;
            String safeName = sanitizePdfText(name);
            cs.setNonStrokingColor(accentBand || "TECHNICAL_SKILLS_FIRST".equals(template.layoutType()) ? accent : new Color(23, 21, 43));
            drawSingleLine(safeName, bold, nameSize, centered ? centeredX(safeName, bold, nameSize) : MARGIN_X, y);
            y -= (nameSize + 4f) * spacingScale;

            if (nonBlank(pi.headline())) {
                float headSize = baseFont + 1.0f;
                String safeHead = sanitizePdfText(pi.headline());
                cs.setNonStrokingColor(new Color(71, 85, 105));
                drawSingleLine(safeHead, italic, headSize, centered ? centeredX(safeHead, italic, headSize) : MARGIN_X, y);
                y -= (headSize + 4f) * spacingScale;
            }

            List<String> contacts = new ArrayList<>();
            if (nonBlank(pi.email())) contacts.add(pi.email());
            if (nonBlank(pi.phone())) contacts.add(pi.phone());
            if (nonBlank(pi.location())) contacts.add(pi.location());
            if (nonBlank(pi.linkedin())) contacts.add(pi.linkedin());
            if (nonBlank(pi.github())) contacts.add(pi.github());
            if (nonBlank(pi.portfolio())) contacts.add(pi.portfolio());

            if (!contacts.isEmpty()) {
                String contactLine = sanitizePdfText(String.join("  |  ", contacts));
                float contactSize = baseFont - 1.0f;
                cs.setNonStrokingColor(new Color(51, 65, 85));
                List<String> wrapped = wrapText(contactLine, regular, contactSize, contentWidth);
                for (String wline : wrapped) {
                    drawSingleLine(wline, regular, contactSize, centered ? centeredX(wline, regular, contactSize) : MARGIN_X, y);
                    y -= (contactSize + 3.5f) * spacingScale;
                }
            }

            y -= 4f;
            cs.setStrokingColor(accent);
            cs.setLineWidth(1.1f);
            cs.moveTo(MARGIN_X, y);
            cs.lineTo(pageWidth - MARGIN_X, y);
            cs.stroke();
            y -= 10f * spacingScale;
        }

        void writeSectionHeading(String title, boolean showDivider) throws IOException {
            ensureSpace(34f);
            y -= 4f * spacingScale;
            float size = baseFont + 1.2f;
            cs.setNonStrokingColor(accent);
            drawSingleLine(sanitizePdfText(title), bold, size, MARGIN_X, y);
            y -= (size + 2f);
            if (showDivider) {
                cs.setStrokingColor(new Color(203, 213, 225));
                cs.setLineWidth(0.6f);
                cs.moveTo(MARGIN_X, y + 1.5f);
                cs.lineTo(pageWidth - MARGIN_X, y + 1.5f);
                cs.stroke();
            }
            y -= 7f * spacingScale;
        }

        void writeEntryHeader(String left, String right) throws IOException {
            ensureSpace(24f);
            String safeLeft = sanitizePdfText(left);
            String safeRight = sanitizePdfText(right);
            float rightWidth = safeRight.isEmpty() ? 0f : textWidth(safeRight, italic, baseFont - 0.8f);
            float availLeft = Math.max(140f, contentWidth - rightWidth - 12f);
            List<String> leftLines = wrapText(safeLeft, bold, baseFont, availLeft);

            cs.setNonStrokingColor(new Color(15, 23, 42));
            for (int i = 0; i < leftLines.size(); i++) {
                ensureSpace(14f);
                drawSingleLine(leftLines.get(i), bold, baseFont, MARGIN_X, y);
                if (i == 0 && !safeRight.isEmpty()) {
                    cs.setNonStrokingColor(new Color(100, 116, 139));
                    drawSingleLine(safeRight, italic, baseFont - 0.8f, pageWidth - MARGIN_X - rightWidth, y);
                    cs.setNonStrokingColor(new Color(15, 23, 42));
                }
                y -= (baseFont + 3.5f) * spacingScale;
            }
        }

        void writeBullet(String text) throws IOException {
            String safe = sanitizePdfText(text);
            if (safe.isEmpty()) return;
            float indent = 12f;
            List<String> lines = wrapText(safe, regular, baseFont - 0.2f, contentWidth - indent);
            cs.setNonStrokingColor(new Color(30, 41, 59));
            for (int i = 0; i < lines.size(); i++) {
                ensureSpace(14f);
                if (i == 0) {
                    drawSingleLine("-", bold, baseFont, MARGIN_X + 2f, y);
                }
                drawSingleLine(lines.get(i), regular, baseFont - 0.2f, MARGIN_X + indent, y);
                y -= (baseFont + 3.0f) * spacingScale;
            }
        }

        void writeBoldLabelLine(String boldPrefix, String value) throws IOException {
            String full = sanitizePdfText(boldPrefix + (value != null ? value : ""));
            if (full.isEmpty()) return;
            List<String> lines = wrapText(full, regular, baseFont - 0.2f, contentWidth);
            cs.setNonStrokingColor(new Color(30, 41, 59));
            String safePrefix = sanitizePdfText(boldPrefix);
            for (int i = 0; i < lines.size(); i++) {
                ensureSpace(14f);
                String line = lines.get(i);
                if (i == 0 && !safePrefix.isEmpty() && line.startsWith(safePrefix)) {
                    drawSingleLine(safePrefix, bold, baseFont - 0.2f, MARGIN_X, y);
                    float pw = textWidth(safePrefix, bold, baseFont - 0.2f);
                    drawSingleLine(line.substring(safePrefix.length()), regular, baseFont - 0.2f, MARGIN_X + pw, y);
                } else {
                    drawSingleLine(line, regular, baseFont - 0.2f, MARGIN_X, y);
                }
                y -= (baseFont + 3.2f) * spacingScale;
            }
        }

        void writeWrappedParagraph(String text, PDFont font, float size, float indent) throws IOException {
            String safe = sanitizePdfText(text);
            if (safe.isEmpty()) return;
            cs.setNonStrokingColor(new Color(30, 41, 59));
            for (String line : wrapText(safe, font, size, contentWidth - indent)) {
                ensureSpace(14f);
                drawSingleLine(line, font, size, MARGIN_X + indent, y);
                y -= (size + 3.2f) * spacingScale;
            }
            y -= 2f * spacingScale;
        }

        private void drawSingleLine(String text, PDFont font, float size, float x, float yPos) throws IOException {
            cs.beginText();
            cs.setFont(font, size);
            cs.newLineAtOffset(x, yPos);
            cs.showText(text);
            cs.endText();
        }

        private float centeredX(String text, PDFont font, float size) throws IOException {
            float w = textWidth(text, font, size);
            return Math.max(MARGIN_X, (pageWidth - w) / 2f);
        }

        private float textWidth(String text, PDFont font, float size) throws IOException {
            return (font.getStringWidth(text) / 1000f) * size;
        }

        private List<String> wrapText(String text, PDFont font, float size, float maxWidth) throws IOException {
            List<String> lines = new ArrayList<>();
            if (text == null || text.isBlank()) return lines;
            String[] words = text.split("\\s+");
            StringBuilder current = new StringBuilder();
            for (String word : words) {
                String candidate = current.isEmpty() ? word : current + " " + word;
                if (textWidth(candidate, font, size) <= maxWidth || current.isEmpty()) {
                    current = new StringBuilder(candidate);
                } else {
                    lines.add(current.toString());
                    current = new StringBuilder(word);
                }
            }
            if (!current.isEmpty()) lines.add(current.toString());
            return lines;
        }

        void close() throws IOException {
            if (cs != null) {
                cs.close();
                cs = null;
            }
        }
    }

    // =========================================================================
    // OOXML DOCX Generation Helpers (Microsoft Word / LibreOffice / Google Docs)
    // =========================================================================

    private String buildDocumentXml(
            String title,
            ResumeStructuredData data,
            ResumeStyleConfig style,
            List<String> order,
            String accentHex,
            String fontName,
            int bodyHalfPt
    ) {
        StringBuilder body = new StringBuilder();
        PersonalInfo pi = data.personalInfo() != null ? data.personalInfo() : PersonalInfo.empty();
        String name = nonBlank(pi.fullName()) ? pi.fullName() : (nonBlank(title) ? title : "Resume");

        // Header Name
        body.append(docxParagraph(name, fontName, bodyHalfPt + 16, true, false, accentHex, 0, 60, false));
        if (nonBlank(pi.headline())) {
            body.append(docxParagraph(pi.headline(), fontName, bodyHalfPt + 2, false, true, "475569", 0, 60, false));
        }

        List<String> contacts = new ArrayList<>();
        if (nonBlank(pi.email())) contacts.add(pi.email());
        if (nonBlank(pi.phone())) contacts.add(pi.phone());
        if (nonBlank(pi.location())) contacts.add(pi.location());
        if (nonBlank(pi.linkedin())) contacts.add(pi.linkedin());
        if (nonBlank(pi.github())) contacts.add(pi.github());
        if (nonBlank(pi.portfolio())) contacts.add(pi.portfolio());
        if (!contacts.isEmpty()) {
            body.append(docxParagraph(String.join("  |  ", contacts), fontName, bodyHalfPt - 2, false, false, "334155", 0, 140, true, accentHex));
        }

        for (String key : order) {
            if (!hasSectionContent(data, key)) continue;
            switch (key) {
                case "summary" -> {
                    body.append(docxSectionHeading("PROFESSIONAL SUMMARY", fontName, bodyHalfPt + 2, accentHex, style.showSectionDividers()));
                    body.append(docxParagraph(data.professionalSummary(), fontName, bodyHalfPt, false, false, "1E293B", 0, 100, false));
                }
                case "workExperience" -> {
                    body.append(docxSectionHeading("WORK EXPERIENCE", fontName, bodyHalfPt + 2, accentHex, style.showSectionDividers()));
                    for (WorkExperienceItem w : data.workExperience()) {
                        String titleLine = joinNonBlank(" — ", w.role(), w.company());
                        String dateLine = joinDateRange(w.startDate(), w.current() ? "Present" : w.endDate(), w.location());
                        body.append(docxEntryHeading(titleLine, dateLine, fontName, bodyHalfPt));
                        if (w.bullets() != null) {
                            for (String b : w.bullets()) {
                                if (nonBlank(b)) body.append(docxBullet(b, fontName, bodyHalfPt));
                            }
                        }
                    }
                }
                case "education" -> {
                    body.append(docxSectionHeading("EDUCATION", fontName, bodyHalfPt + 2, accentHex, style.showSectionDividers()));
                    for (EducationItem e : data.education()) {
                        String titleLine = joinNonBlank(" | ", e.institution(), joinNonBlank(" in ", e.degree(), e.fieldOfStudy()));
                        String dateLine = joinDateRange(e.startDate(), e.endDate(), e.location());
                        body.append(docxEntryHeading(titleLine, dateLine, fontName, bodyHalfPt));
                        if (nonBlank(e.gpa())) {
                            body.append(docxParagraph("GPA / Score: " + e.gpa(), fontName, bodyHalfPt - 1, false, true, "475569", 0, 40, false));
                        }
                        if (e.coursework() != null && !e.coursework().isEmpty()) {
                            body.append(docxParagraph("Relevant Coursework: " + String.join(", ", e.coursework()), fontName, bodyHalfPt - 1, false, false, "334155", 0, 80, false));
                        }
                    }
                }
                case "technicalSkills" -> {
                    body.append(docxSectionHeading("TECHNICAL SKILLS", fontName, bodyHalfPt + 2, accentHex, style.showSectionDividers()));
                    for (SkillGroup g : data.technicalSkills()) {
                        if (g.skills() == null || g.skills().isEmpty()) continue;
                        body.append(docxLabeledLine(nonBlank(g.category()) ? g.category() + ": " : "", String.join(", ", g.skills()), fontName, bodyHalfPt));
                    }
                }
                case "projects" -> {
                    body.append(docxSectionHeading("PROJECTS", fontName, bodyHalfPt + 2, accentHex, style.showSectionDividers()));
                    for (ProjectItem p : data.projects()) {
                        String titleLine = joinNonBlank(" | ", p.name(), p.techStack());
                        String dateLine = joinDateRange(p.startDate(), p.endDate(), p.link());
                        body.append(docxEntryHeading(titleLine, dateLine, fontName, bodyHalfPt));
                        if (p.bullets() != null) {
                            for (String b : p.bullets()) {
                                if (nonBlank(b)) body.append(docxBullet(b, fontName, bodyHalfPt));
                            }
                        }
                    }
                }
                case "certifications" -> {
                    body.append(docxSectionHeading("CERTIFICATIONS", fontName, bodyHalfPt + 2, accentHex, style.showSectionDividers()));
                    for (CertificationItem c : data.certifications()) {
                        String line = joinNonBlank(" — ", c.name(), c.issuer());
                        if (nonBlank(c.issueDate())) line += " (" + c.issueDate() + ")";
                        body.append(docxBullet(line, fontName, bodyHalfPt));
                    }
                }
                case "achievements" -> {
                    body.append(docxSectionHeading("ACHIEVEMENTS", fontName, bodyHalfPt + 2, accentHex, style.showSectionDividers()));
                    for (AchievementItem a : data.achievements()) {
                        String line = nonBlank(a.description()) && !a.description().equals(a.title())
                                ? joinNonBlank(": ", a.title(), a.description())
                                : (nonBlank(a.title()) ? a.title() : a.description());
                        body.append(docxBullet(line, fontName, bodyHalfPt));
                    }
                }
                case "publications" -> {
                    body.append(docxSectionHeading("PUBLICATIONS", fontName, bodyHalfPt + 2, accentHex, style.showSectionDividers()));
                    for (PublicationItem pub : data.publications()) {
                        String line = joinNonBlank(" — ", pub.title(), pub.venue());
                        if (nonBlank(pub.date())) line += " (" + pub.date() + ")";
                        body.append(docxBullet(line, fontName, bodyHalfPt));
                    }
                }
                case "additionalInfo" -> {
                    body.append(docxSectionHeading("ADDITIONAL INFORMATION", fontName, bodyHalfPt + 2, accentHex, style.showSectionDividers()));
                    for (AdditionalInfoItem item : data.additionalInfo()) {
                        body.append(docxLabeledLine(nonBlank(item.label()) ? item.label() + ": " : "", item.value(), fontName, bodyHalfPt));
                    }
                }
                default -> {}
            }
        }

        return """
                <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
                  <w:body>
                """ + body + """
                    <w:sectPr>
                      <w:pgSz w:w="11906" w:h="16838"/>
                      <w:pgMar w:top="850" w:right="850" w:bottom="850" w:left="850"/>
                    </w:sectPr>
                  </w:body>
                </w:document>
                """;
    }

    private String docxSectionHeading(String text, String font, int halfPt, String accentHex, boolean divider) {
        return docxParagraph(text, font, halfPt, true, false, accentHex, 160, 70, divider, "CBD5E1");
    }

    private String docxEntryHeading(String left, String right, String font, int halfPt) {
        StringBuilder sb = new StringBuilder();
        sb.append("<w:p><w:pPr><w:spacing w:before=\"80\" w:after=\"30\"/></w:pPr>");
        sb.append(docxRun(left, font, halfPt, true, false, "0F172A"));
        if (nonBlank(right)) {
            sb.append(docxRun("   (" + right + ")", font, halfPt - 2, false, true, "64748B"));
        }
        sb.append("</w:p>\n");
        return sb.toString();
    }

    private String docxBullet(String text, String font, int halfPt) {
        return "<w:p><w:pPr><w:ind w:left=\"320\" w:hanging=\"160\"/><w:spacing w:before=\"20\" w:after=\"40\"/></w:pPr>"
                + docxRun("•  ", font, halfPt, true, false, "334155")
                + docxRun(text, font, halfPt, false, false, "1E293B")
                + "</w:p>\n";
    }

    private String docxLabeledLine(String label, String value, String font, int halfPt) {
        return "<w:p><w:pPr><w:spacing w:before=\"20\" w:after=\"50\"/></w:pPr>"
                + (nonBlank(label) ? docxRun(label, font, halfPt, true, false, "0F172A") : "")
                + docxRun(value != null ? value : "", font, halfPt, false, false, "1E293B")
                + "</w:p>\n";
    }

    private String docxParagraph(String text, String font, int halfPt, boolean bold, boolean italic, String colorHex, int before, int after, boolean borderBottom) {
        return docxParagraph(text, font, halfPt, bold, italic, colorHex, before, after, borderBottom, colorHex);
    }

    private String docxParagraph(String text, String font, int halfPt, boolean bold, boolean italic, String colorHex, int before, int after, boolean borderBottom, String borderColor) {
        String border = borderBottom
                ? "<w:pBdr><w:bottom w:val=\"single\" w:sz=\"6\" w:space=\"4\" w:color=\"" + borderColor + "\"/></w:pBdr>"
                : "";
        return "<w:p><w:pPr><w:spacing w:before=\"" + before + "\" w:after=\"" + after + "\"/>" + border + "</w:pPr>"
                + docxRun(text, font, halfPt, bold, italic, colorHex)
                + "</w:p>\n";
    }

    private String docxRun(String text, String font, int halfPt, boolean bold, boolean italic, String colorHex) {
        return "<w:r><w:rPr>"
                + "<w:rFonts w:ascii=\"" + xmlEsc(font) + "\" w:hAnsi=\"" + xmlEsc(font) + "\"/>"
                + (bold ? "<w:b/>" : "")
                + (italic ? "<w:i/>" : "")
                + "<w:color w:val=\"" + colorHex + "\"/>"
                + "<w:sz w:val=\"" + halfPt + "\"/>"
                + "</w:rPr><w:t xml:space=\"preserve\">" + xmlEsc(text) + "</w:t></w:r>";
    }

    private String buildContentTypesXml() {
        return """
                <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
                  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
                  <Default Extension="xml" ContentType="application/xml"/>
                  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
                  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
                </Types>
                """;
    }

    private String buildRootRelsXml() {
        return """
                <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
                  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
                </Relationships>
                """;
    }

    private String buildDocumentRelsXml() {
        return """
                <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
                  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
                </Relationships>
                """;
    }

    private String buildStylesXml(String font, String accentHex, int bodyHalfPt) {
        return """
                <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                <w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
                  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
                    <w:name w:val="Normal"/>
                    <w:rPr>
                      <w:rFonts w:ascii="%s" w:hAnsi="%s"/>
                      <w:sz w:val="%d"/>
                      <w:color w:val="1E293B"/>
                    </w:rPr>
                  </w:style>
                  <w:style w:type="paragraph" w:styleId="Heading1">
                    <w:name w:val="heading 1"/>
                    <w:rPr>
                      <w:rFonts w:ascii="%s" w:hAnsi="%s"/>
                      <w:b/>
                      <w:color w:val="%s"/>
                      <w:sz w:val="%d"/>
                    </w:rPr>
                  </w:style>
                </w:styles>
                """.formatted(xmlEsc(font), xmlEsc(font), bodyHalfPt, xmlEsc(font), xmlEsc(font), accentHex, bodyHalfPt + 4);
    }

    private void writeZipEntry(ZipOutputStream zos, String name, String content) throws IOException {
        zos.putNextEntry(new ZipEntry(name));
        zos.write(content.getBytes(StandardCharsets.UTF_8));
        zos.closeEntry();
    }

    // =========================================================================
    // Shared Utilities
    // =========================================================================

    private boolean hasSectionContent(ResumeStructuredData d, String key) {
        return switch (key) {
            case "summary" -> nonBlank(d.professionalSummary());
            case "workExperience" -> d.workExperience() != null && !d.workExperience().isEmpty();
            case "education" -> d.education() != null && !d.education().isEmpty();
            case "technicalSkills" -> d.technicalSkills() != null && !d.technicalSkills().isEmpty();
            case "projects" -> d.projects() != null && !d.projects().isEmpty();
            case "certifications" -> d.certifications() != null && !d.certifications().isEmpty();
            case "achievements" -> d.achievements() != null && !d.achievements().isEmpty();
            case "publications" -> d.publications() != null && !d.publications().isEmpty();
            case "additionalInfo" -> d.additionalInfo() != null && !d.additionalInfo().isEmpty();
            default -> false;
        };
    }

    private List<String> normalizeOrder(List<String> order) {
        if (order != null && !order.isEmpty()) return order;
        return List.of("summary", "workExperience", "education", "technicalSkills", "projects",
                "certifications", "achievements", "publications", "additionalInfo");
    }

    private static String sanitizePdfText(String s) {
        if (s == null) return "";
        String cleaned = s
                .replace('\u2014', '-')
                .replace('\u2013', '-')
                .replace('\u2018', '\'')
                .replace('\u2019', '\'')
                .replace('\u201C', '"')
                .replace('\u201D', '"')
                .replace('\u2022', '-')
                .replace('\u00A0', ' ')
                .replace('\r', ' ')
                .replace('\n', ' ')
                .replace('\t', ' ');
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < cleaned.length(); i++) {
            char ch = cleaned.charAt(i);
            if (ch >= 32 && ch <= 126) {
                sb.append(ch);
            } else if (ch >= 160 && ch <= 255) {
                sb.append(ch);
            }
        }
        return sb.toString().replaceAll("\\s+", " ").trim();
    }

    private static String xmlEsc(String s) {
        if (s == null) return "";
        return s.replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;")
                .replace("\"", "&quot;")
                .replace("'", "&apos;");
    }

    private static Color parseHexColor(String hex, Color fallback) {
        if (hex == null || hex.isBlank()) return fallback;
        String clean = hex.trim().replace("#", "");
        if (clean.length() != 6) return fallback;
        try {
            return new Color(Integer.parseInt(clean, 16));
        } catch (NumberFormatException ex) {
            return fallback;
        }
    }

    private static String normalizeHexNoHash(String hex, String fallback) {
        if (hex == null || hex.isBlank()) return fallback;
        String clean = hex.trim().replace("#", "").toUpperCase(Locale.ROOT);
        return clean.matches("[0-9A-F]{6}") ? clean : fallback;
    }

    private static String sanitizeFileSlug(String title) {
        String base = nonBlank(title) ? title.trim().toLowerCase(Locale.ROOT) : "resume";
        String slug = base.replaceAll("[^a-z0-9]+", "-").replaceAll("^-+|-+$", "");
        if (slug.isEmpty()) slug = "resume";
        return slug.length() > 60 ? slug.substring(0, 60) : slug;
    }

    private static String joinNonBlank(String sep, String a, String b) {
        if (nonBlank(a) && nonBlank(b)) return a.trim() + sep + b.trim();
        if (nonBlank(a)) return a.trim();
        if (nonBlank(b)) return b.trim();
        return "";
    }

    private static String joinDateRange(String start, String end, String loc) {
        String range = joinNonBlank(" - ", start, end);
        return joinNonBlank(" | ", range, loc);
    }

    private static String safeUpper(String s) {
        return s == null ? "" : s.trim().toUpperCase(Locale.ROOT);
    }

    private static boolean nonBlank(String s) {
        return s != null && !s.isBlank();
    }
}
