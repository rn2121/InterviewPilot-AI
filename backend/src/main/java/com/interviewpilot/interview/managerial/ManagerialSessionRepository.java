package com.interviewpilot.interview.managerial;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ManagerialSessionRepository extends JpaRepository<ManagerialSessionEntity, UUID> {
    List<ManagerialSessionEntity> findByUserIdOrderByCreatedAtDesc(UUID userId);
}
