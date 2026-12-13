package com.interviewpilot.integration;

import com.interviewpilot.config.AppProperties;
import jakarta.mail.internet.MimeMessage;
import java.nio.charset.StandardCharsets;
import java.util.Properties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.lang.Nullable;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;
import org.springframework.web.util.HtmlUtils;

/**
 * Transactional Email Service powered by Spring JavaMailSender (Jakarta Mail SMTP).
 *
 * Transparency & Security Guarantees:
 * - In `smtp` mode, creates and sends a real multipart (plain-text + HTML) MIME message
 *   through the configured SMTP server using `JavaMailSender`.
 * - Includes real single-use verification and password-reset URLs in delivered emails.
 * - Never claims `externallyDelivered = true` when SMTP is unconfigured or delivery fails.
 * - In `local-log` mode, explicitly marks `LOCAL_LOG_ONLY` and logs metadata only
 *   (never logs raw credentials, passwords, or secret verification/reset tokens).
 */
@Service
public class EmailService {
    private static final Logger log = LoggerFactory.getLogger(EmailService.class);

    public record EmailDispatchResult(boolean externallyDelivered, String deliveryMode, String detail) {}

    private final AppProperties properties;
    @Nullable
    private final JavaMailSender injectedMailSender;

    @Autowired
    public EmailService(AppProperties properties, @Autowired(required = false) @Nullable JavaMailSender injectedMailSender) {
        this.properties = properties;
        this.injectedMailSender = injectedMailSender;
    }

    public EmailService(AppProperties properties) {
        this(properties, null);
    }

    public EmailDispatchResult sendVerificationEmail(String recipientEmail, String verificationUrl) {
        String safeUrl = resolveAbsoluteUrl(verificationUrl);
        String subject = "Verify your InterviewPilot AI account";
        String plainBody = """
                Welcome to InterviewPilot AI!

                Please verify your email address by opening the single-use link below:
                %s

                If you did not create an InterviewPilot AI account, you can safely ignore this message.
                """.formatted(safeUrl);
        String htmlBody = buildHtmlTemplate(
                "Verify your email address",
                "Welcome to InterviewPilot AI! Click the button below to confirm your email address and activate full access.",
                "Verify Email Address",
                safeUrl,
                "If the button doesn't work, copy and paste this link into your browser: " + HtmlUtils.htmlEscape(safeUrl)
        );
        return dispatch(recipientEmail, subject, plainBody, htmlBody, "Verification link email");
    }

    public EmailDispatchResult sendPasswordResetEmail(String recipientEmail, String resetUrl) {
        String safeUrl = resolveAbsoluteUrl(resetUrl);
        String subject = "Reset your InterviewPilot AI password";
        String plainBody = """
                We received a request to reset your InterviewPilot AI password.

                Open the single-use password reset link below (valid for 30 minutes):
                %s

                If you did not request a password reset, no action is needed and your account remains secure.
                """.formatted(safeUrl);
        String htmlBody = buildHtmlTemplate(
                "Reset your password",
                "Use the single-use link below to set a new password for your InterviewPilot AI account. This link expires in 30 minutes.",
                "Reset Password",
                safeUrl,
                "If you did not request a password reset, you can safely ignore this email."
        );
        return dispatch(recipientEmail, subject, plainBody, htmlBody, "Password reset link email");
    }

    public EmailDispatchResult sendPaymentReceipt(String recipientEmail, String invoiceNumber, String itemTitle, int amountInr) {
        String dashboardUrl = resolveAbsoluteUrl("/pricing");
        String subject = "Payment Confirmed — Invoice " + invoiceNumber;
        String plainBody = """
                Thank you for your purchase on InterviewPilot AI.

                Invoice Number: %s
                Item: %s
                Amount Paid: INR %d

                Your paid access has been unlocked and is immediately available in your workspace:
                %s
                """.formatted(invoiceNumber, itemTitle, amountInr, dashboardUrl);
        String htmlBody = buildHtmlTemplate(
                "Payment Confirmed",
                "Invoice <strong>" + HtmlUtils.htmlEscape(invoiceNumber) + "</strong> has been verified.<br/>"
                        + "Item: <strong>" + HtmlUtils.htmlEscape(itemTitle) + "</strong><br/>"
                        + "Amount Paid: <strong>INR " + amountInr + "</strong>",
                "View Billing & Access",
                dashboardUrl,
                "Keep this email for your billing records."
        );
        return dispatch(recipientEmail, subject, plainBody, htmlBody,
                "Payment receipt for invoice " + invoiceNumber + " (INR " + amountInr + ")");
    }

    public EmailDispatchResult sendInterviewReportReady(String recipientEmail, String roleTitle, int overallScore) {
        String reportsUrl = resolveAbsoluteUrl("/reports");
        String subject = "AI Mock Interview Scorecard Ready — " + overallScore + "/100";
        String plainBody = """
                Your AI Mock Interview evaluation report is ready!

                Role: %s
                Overall Score: %d/100

                Review your full 8-dimension competency scorecard and improvement roadmap here:
                %s
                """.formatted(roleTitle, overallScore, reportsUrl);
        String htmlBody = buildHtmlTemplate(
                "Your Interview Scorecard Is Ready",
                "Your <strong>" + HtmlUtils.htmlEscape(roleTitle) + "</strong> mock interview has been evaluated at "
                        + "<strong>" + overallScore + "/100</strong>.",
                "View Full Report",
                reportsUrl,
                "Track your progress and weak topics directly in your InterviewPilot AI dashboard."
        );
        return dispatch(recipientEmail, subject, plainBody, htmlBody,
                roleTitle + " interview evaluated at " + overallScore + "/100");
    }

    public EmailDispatchResult sendContestReminderEmail(
            String recipientEmail, String contestTitle, String scheduleIst, String contestPath
    ) {
        String contestUrl = resolveAbsoluteUrl(contestPath != null ? contestPath : "/contests");
        String subject = "InterviewPilot Weekly Contest Reminder — " + contestTitle;
        String plainBody = """
                Your InterviewPilot Weekly Coding Contest is coming up!

                Contest: %s
                Start Time: %s

                Register and join the Contest Arena here:
                %s
                """.formatted(contestTitle, scheduleIst, contestUrl);
        String htmlBody = buildHtmlTemplate(
                "Weekly Coding Contest Reminder",
                "<strong>" + HtmlUtils.htmlEscape(contestTitle) + "</strong> is scheduled for <strong>"
                        + HtmlUtils.htmlEscape(scheduleIst) + "</strong>.",
                "Join Contest",
                contestUrl,
                "You can update your contest reminder preferences anytime inside InterviewPilot Weekly Contests."
        );
        return dispatch(recipientEmail, subject, plainBody, htmlBody,
                "Weekly contest reminder for " + contestTitle);
    }

    private EmailDispatchResult dispatch(
            String to,
            String subject,
            String plainBody,
            String htmlBody,
            String safeLogSummary
    ) {
        AppProperties.Email cfg = properties.getEmail();
        String provider = cfg.getProvider() != null ? cfg.getProvider().trim() : "local-log";

        if ("smtp".equalsIgnoreCase(provider)) {
            if (injectedMailSender == null && (cfg.getSmtpHost() == null || cfg.getSmtpHost().isBlank())) {
                log.warn("[EmailService:SMTP_UNCONFIGURED] EMAIL_PROVIDER=smtp but SMTP_HOST is blank; refusing to claim delivery for to={}", maskEmail(to));
                return new EmailDispatchResult(false, "SMTP_UNCONFIGURED",
                        "EMAIL_PROVIDER=smtp requires SMTP_HOST to be configured.");
            }

            try {
                JavaMailSender sender = injectedMailSender != null ? injectedMailSender : buildMailSender(cfg);
                MimeMessage message = sender.createMimeMessage();
                MimeMessageHelper helper = new MimeMessageHelper(message, true, StandardCharsets.UTF_8.name());
                String fromAddr = (cfg.getFromAddress() != null && !cfg.getFromAddress().isBlank())
                        ? cfg.getFromAddress().trim()
                        : "no-reply@interviewpilot.ai";
                helper.setFrom(fromAddr);
                helper.setTo(to.trim());
                helper.setSubject(subject);
                helper.setText(plainBody, htmlBody);

                sender.send(message);
                log.info("[EmailService:SMTP] Delivered email to={} subject='{}' host={}",
                        maskEmail(to), subject, cfg.getSmtpHost());
                return new EmailDispatchResult(true, "SMTP", "Delivered via SMTP host " + cfg.getSmtpHost());
            } catch (Exception ex) {
                log.error("[EmailService:SMTP_FAILED] Delivery failed to={} subject='{}' reason={}",
                        maskEmail(to), subject, ex.getClass().getSimpleName());
                return new EmailDispatchResult(false, "SMTP_FAILED",
                        "SMTP delivery failed (" + ex.getClass().getSimpleName() + "). Check SMTP host, port, TLS, and credentials.");
            }
        }

        // Honest development log-only mode: NEVER claims external delivery and NEVER logs raw reset/verification tokens
        log.info("[EmailService:LOCAL_LOG_ONLY] to={} subject='{}' summary='{}'", maskEmail(to), subject, safeLogSummary);
        return new EmailDispatchResult(false, "LOCAL_LOG_ONLY",
                "Email logged locally only; configure EMAIL_PROVIDER=smtp and SMTP credentials for live delivery.");
    }

    private JavaMailSender buildMailSender(AppProperties.Email cfg) {
        JavaMailSenderImpl sender = new JavaMailSenderImpl();
        sender.setHost(cfg.getSmtpHost().trim());
        sender.setPort(cfg.getSmtpPort() > 0 ? cfg.getSmtpPort() : 587);
        sender.setDefaultEncoding(StandardCharsets.UTF_8.name());

        boolean hasCreds = cfg.getSmtpUsername() != null && !cfg.getSmtpUsername().isBlank();
        if (hasCreds) {
            sender.setUsername(cfg.getSmtpUsername().trim());
            sender.setPassword(cfg.getSmtpPassword() != null ? cfg.getSmtpPassword() : "");
        }

        Properties props = sender.getJavaMailProperties();
        props.put("mail.transport.protocol", "smtp");
        props.put("mail.smtp.auth", String.valueOf(hasCreds && cfg.isSmtpAuth()));
        props.put("mail.smtp.starttls.enable", String.valueOf(cfg.isSmtpStartTls()));
        String timeout = String.valueOf(Math.max(1000, cfg.getSmtpTimeoutMs()));
        props.put("mail.smtp.connectiontimeout", timeout);
        props.put("mail.smtp.timeout", timeout);
        props.put("mail.smtp.writetimeout", timeout);
        return sender;
    }

    private String resolveAbsoluteUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.isBlank()) {
            return properties.getEmail().getFrontendBaseUrl();
        }
        String trimmed = rawUrl.trim();
        if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
            return trimmed;
        }
        String base = properties.getEmail().getFrontendBaseUrl();
        if (base == null || base.isBlank()) {
            base = "http://localhost:5173";
        }
        String cleanBase = base.replaceAll("/+$", "");
        String cleanPath = trimmed.startsWith("/") ? trimmed : "/" + trimmed;
        return cleanBase + cleanPath;
    }

    private String buildHtmlTemplate(String heading, String bodyHtml, String ctaLabel, String ctaUrl, String footerNote) {
        String safeHref = HtmlUtils.htmlEscape(ctaUrl);
        return """
                <!DOCTYPE html>
                <html lang="en">
                <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#0f172a; color:#e2e8f0; padding:24px;">
                  <div style="max-width:560px; margin:0 auto; background:#1e293b; border-radius:12px; padding:28px; border:1px solid #334155;">
                    <h2 style="margin:0 0 12px 0; color:#f8fafc;">%s</h2>
                    <p style="line-height:1.6; color:#cbd5e1; margin:0 0 20px 0;">%s</p>
                    <p style="margin:0 0 20px 0;">
                      <a href="%s" style="display:inline-block; background:#6366f1; color:#ffffff; text-decoration:none; padding:12px 20px; border-radius:8px; font-weight:600;">%s</a>
                    </p>
                    <p style="font-size:12px; color:#94a3b8; margin:0;">%s</p>
                  </div>
                </body>
                </html>
                """.formatted(
                HtmlUtils.htmlEscape(heading),
                bodyHtml,
                safeHref,
                HtmlUtils.htmlEscape(ctaLabel),
                footerNote
        );
    }

    private String maskEmail(String email) {
        if (email == null || !email.contains("@")) return "***";
        int at = email.indexOf('@');
        return (at > 2 ? email.substring(0, 2) : email.substring(0, 1)) + "***" + email.substring(at);
    }
}
