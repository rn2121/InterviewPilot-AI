package com.interviewpilot.payment;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "invoices")
public class InvoiceEntity {
    @Id
    private UUID id;

    @Column(name = "invoice_number", nullable = false, unique = true, length = 80)
    private String invoiceNumber;

    @Column(name = "payment_id", nullable = false, unique = true)
    private UUID paymentId;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "subtotal_inr", nullable = false)
    private int subtotalInr;

    @Column(name = "discount_inr", nullable = false)
    private int discountInr = 0;

    @Column(name = "total_inr", nullable = false)
    private int totalInr;

    @Column(nullable = false, length = 10)
    private String currency = "INR";

    @Column(name = "issued_at", nullable = false)
    private Instant issuedAt = Instant.now();

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public String getInvoiceNumber() { return invoiceNumber; }
    public void setInvoiceNumber(String invoiceNumber) { this.invoiceNumber = invoiceNumber; }
    public UUID getPaymentId() { return paymentId; }
    public void setPaymentId(UUID paymentId) { this.paymentId = paymentId; }
    public UUID getUserId() { return userId; }
    public void setUserId(UUID userId) { this.userId = userId; }
    public int getSubtotalInr() { return subtotalInr; }
    public void setSubtotalInr(int subtotalInr) { this.subtotalInr = subtotalInr; }
    public int getDiscountInr() { return discountInr; }
    public void setDiscountInr(int discountInr) { this.discountInr = discountInr; }
    public int getTotalInr() { return totalInr; }
    public void setTotalInr(int totalInr) { this.totalInr = totalInr; }
    public String getCurrency() { return currency; }
    public void setCurrency(String currency) { this.currency = currency; }
    public Instant getIssuedAt() { return issuedAt; }
    public void setIssuedAt(Instant issuedAt) { this.issuedAt = issuedAt; }
}
