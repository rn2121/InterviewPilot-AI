package com.interviewpilot.payment;

import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface InvoiceRepository extends JpaRepository<InvoiceEntity, UUID> {
    boolean existsByPaymentId(UUID paymentId);
}
