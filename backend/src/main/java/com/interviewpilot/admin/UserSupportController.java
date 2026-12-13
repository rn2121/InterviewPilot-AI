package com.interviewpilot.admin;

import com.interviewpilot.admin.EnterpriseAdminDtos.CreateSupportTicketRequest;
import com.interviewpilot.admin.EnterpriseAdminDtos.SupportTicketView;
import com.interviewpilot.common.ApiResponse;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.security.SecurityUtils;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/**
 * Authenticated learner-facing Support Ticket endpoint.
 * Strictly returns ONLY the caller's own tickets and NEVER exposes internal admin notes.
 */
@RestController
@RequestMapping("/api/v1/support")
public class UserSupportController {

    private final EnterpriseAdminService adminService;

    public UserSupportController(EnterpriseAdminService adminService) {
        this.adminService = adminService;
    }

    @PostMapping("/tickets")
    public ResponseEntity<ApiResponse<SupportTicketView>> submitTicket(
            @Valid @RequestBody CreateSupportTicketRequest req
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(
                adminService.createUserTicket(SecurityUtils.currentUserId(), req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/tickets/me")
    public ResponseEntity<ApiResponse<List<SupportTicketView>>> myTickets() {
        return ResponseEntity.ok(ApiResponse.ok(
                adminService.listUserOwnTickets(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }
}
