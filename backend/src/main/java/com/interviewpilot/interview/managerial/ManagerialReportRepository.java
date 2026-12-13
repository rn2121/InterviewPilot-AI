package com.interviewpilot.interview.managerial;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ManagerialReportRepository extends JpaRepository<ManagerialReportEntity, UUID> {
    List<ManagerialReportEntity> findByUserIdOrderByCreatedAtDesc(UUID userId);
    Optional<ManagerialReportEntity> findByInterviewId(UUID interviewId);
}
