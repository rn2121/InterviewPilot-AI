package com.interviewpilot.onboarding;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface OnboardingResponseRepository extends JpaRepository<OnboardingResponseEntity, UUID> {
    Optional<OnboardingResponseEntity> findTopByUserIdOrderByCompletedAtDesc(UUID userId);
}
