package com.interviewpilot.auth;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface UserSessionRepository extends JpaRepository<UserSessionEntity, UUID> {
    List<UserSessionEntity> findByUserIdOrderByCreatedAtDesc(UUID userId);
    Optional<UserSessionEntity> findByIdAndUserId(UUID id, UUID userId);

    @Modifying
    @Query("UPDATE UserSessionEntity s SET s.revoked = true, s.revokedReason = :reason WHERE s.tokenFamilyId = :familyId")
    void revokeByTokenFamilyId(UUID familyId, String reason);

    @Modifying
    @Query("UPDATE UserSessionEntity s SET s.revoked = true, s.revokedReason = :reason WHERE s.userId = :userId AND s.revoked = false")
    void revokeAllForUser(UUID userId, String reason);
}
