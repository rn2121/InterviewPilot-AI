package com.interviewpilot.subscription;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "subscription_plans")
public class SubscriptionPlanEntity {
    @Id
    @Column(length = 80)
    private String id;

    @Column(name = "entitlement_id", nullable = false, unique = true, length = 80)
    private String entitlementId;

    @Column(nullable = false, length = 150)
    private String name;

    @Column(length = 80)
    private String badge;

    @Column(nullable = false, length = 40)
    private String kind;

    @Column(name = "billing_cycle", nullable = false, length = 40)
    private String billingCycle;

    @Column(name = "duration_days")
    private Integer durationDays;

    @Column(name = "interview_pack_credits", nullable = false)
    private int interviewPackCredits = 0;

    @Column(name = "price_inr", nullable = false)
    private int priceInr;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String description;

    @Column(name = "features_json", nullable = false, columnDefinition = "TEXT")
    private String featuresJson = "[]";

    @Column(nullable = false)
    private boolean highlighted = false;

    @Column(nullable = false)
    private boolean active = true;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getEntitlementId() { return entitlementId; }
    public void setEntitlementId(String entitlementId) { this.entitlementId = entitlementId; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public String getBadge() { return badge; }
    public void setBadge(String badge) { this.badge = badge; }
    public String getKind() { return kind; }
    public void setKind(String kind) { this.kind = kind; }
    public String getBillingCycle() { return billingCycle; }
    public void setBillingCycle(String billingCycle) { this.billingCycle = billingCycle; }
    public Integer getDurationDays() { return durationDays; }
    public void setDurationDays(Integer durationDays) { this.durationDays = durationDays; }
    public int getInterviewPackCredits() { return interviewPackCredits; }
    public void setInterviewPackCredits(int interviewPackCredits) { this.interviewPackCredits = interviewPackCredits; }
    public int getPriceInr() { return priceInr; }
    public void setPriceInr(int priceInr) { this.priceInr = priceInr; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
    public String getFeaturesJson() { return featuresJson; }
    public void setFeaturesJson(String featuresJson) { this.featuresJson = featuresJson; }
    public boolean isHighlighted() { return highlighted; }
    public void setHighlighted(boolean highlighted) { this.highlighted = highlighted; }
    public boolean isActive() { return active; }
    public void setActive(boolean active) { this.active = active; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
