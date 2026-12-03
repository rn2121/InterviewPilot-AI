package com.interviewpilot.aptitude;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AptitudeAttemptAnswerRepository extends JpaRepository<AptitudeAttemptAnswerEntity, UUID> {
    List<AptitudeAttemptAnswerEntity> findByAttemptId(UUID attemptId);
    Optional<AptitudeAttemptAnswerEntity> findByAttemptIdAndQuestionId(UUID attemptId, String questionId);
}
