package com.interviewpilot.interview.managerial;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface UserResumeRepository extends JpaRepository<UserResumeEntity, UUID> {
    Optional<UserResumeEntity> findFirstByUserIdAndActiveTrueOrderByCreatedAtDesc(UUID userId);
    Optional<UserResumeEntity> findByIdAndUserIdAndActiveTrue(UUID id, UUID userId);
    List<UserResumeEntity> findByUserIdAndActiveTrue(UUID userId);
}
