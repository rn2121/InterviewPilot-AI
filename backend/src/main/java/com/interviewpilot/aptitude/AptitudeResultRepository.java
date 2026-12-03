package com.interviewpilot.aptitude;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AptitudeResultRepository extends JpaRepository<AptitudeResultEntity, UUID> {
    Optional<AptitudeResultEntity> findByAttemptId(UUID attemptId);
    List<AptitudeResultEntity> findByUserIdOrderByCompletedAtDesc(UUID userId);
}
