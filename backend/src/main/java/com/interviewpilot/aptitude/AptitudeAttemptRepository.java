package com.interviewpilot.aptitude;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AptitudeAttemptRepository extends JpaRepository<AptitudeAttemptEntity, UUID> {
    Optional<AptitudeAttemptEntity> findByIdAndUserId(UUID id, UUID userId);
    Optional<AptitudeAttemptEntity> findFirstByUserIdAndTestIdAndStatusOrderByStartedAtDesc(UUID userId, String testId, String status);
    Page<AptitudeAttemptEntity> findByUserIdOrderByStartedAtDesc(UUID userId, Pageable pageable);
    List<AptitudeAttemptEntity> findByUserIdOrderByStartedAtDesc(UUID userId);
}
