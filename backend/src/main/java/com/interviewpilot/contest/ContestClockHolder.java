package com.interviewpilot.contest;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.concurrent.atomic.AtomicReference;
import org.springframework.stereotype.Component;

/**
 * Authoritative server clock abstraction for Weekly Contest scheduling,
 * countdowns, deadline enforcement, and reminder delivery.
 *
 * Production always runs on Clock.systemUTC(). Tests can deterministically
 * set a fixed UTC instant (or IST ZonedDateTime) and reset afterwards without
 * waiting for actual Saturday or Sunday wall-clock dates.
 */
@Component
public class ContestClockHolder {
    public static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    private final AtomicReference<Clock> clockRef = new AtomicReference<>(Clock.systemUTC());

    public Clock clock() {
        return clockRef.get();
    }

    public Instant now() {
        return clockRef.get().instant();
    }

    public ZonedDateTime nowIst() {
        return ZonedDateTime.ofInstant(now(), IST);
    }

    public void setFixedClock(Instant fixedUtcInstant) {
        clockRef.set(Clock.fixed(fixedUtcInstant, ZoneId.of("UTC")));
    }

    public void setClock(Clock customClock) {
        clockRef.set(customClock != null ? customClock : Clock.systemUTC());
    }

    public void resetToSystemUtc() {
        clockRef.set(Clock.systemUTC());
    }
}
