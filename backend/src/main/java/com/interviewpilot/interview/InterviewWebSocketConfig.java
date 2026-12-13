package com.interviewpilot.interview;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewpilot.config.AppProperties;
import com.interviewpilot.interview.InterviewOrchestratorService.InterviewTurnResponse;
import com.interviewpilot.interview.InterviewOrchestratorService.SubmitTurnRequest;
import com.interviewpilot.security.AuthenticatedPrincipal;
import com.interviewpilot.security.JwtService;
import java.net.URI;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicLong;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import org.springframework.web.socket.server.HandshakeInterceptor;

@Configuration
@EnableWebSocket
public class InterviewWebSocketConfig implements WebSocketConfigurer {

    private final InterviewSocketHandler handler;
    private final JwtService jwtService;
    private final AppProperties properties;

    public InterviewWebSocketConfig(InterviewSocketHandler handler, JwtService jwtService, AppProperties properties) {
        this.handler = handler;
        this.jwtService = jwtService;
        this.properties = properties;
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        registry.addHandler(handler, "/ws/interviews")
                .addInterceptors(new JwtHandshakeInterceptor(jwtService))
                .setAllowedOrigins(properties.getCors().getAllowedOrigins().toArray(new String[0]));
    }

    static final class JwtHandshakeInterceptor implements HandshakeInterceptor {
        private final JwtService jwtService;

        JwtHandshakeInterceptor(JwtService jwtService) {
            this.jwtService = jwtService;
        }

        @Override
        public boolean beforeHandshake(
                ServerHttpRequest request,
                ServerHttpResponse response,
                WebSocketHandler wsHandler,
                Map<String, Object> attributes
        ) {
            String token = extractToken(request);
            if (token == null || token.isBlank()) {
                return false;
            }
            try {
                AuthenticatedPrincipal principal = jwtService.parseAccessToken(token);
                attributes.put("principal", principal);
                attributes.put("seq", new AtomicLong(0));
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @Override
        public void afterHandshake(ServerHttpRequest req, ServerHttpResponse res, WebSocketHandler h, Exception ex) {}

        private String extractToken(ServerHttpRequest req) {
            String auth = req.getHeaders().getFirst("Authorization");
            if (auth != null && auth.startsWith("Bearer ")) {
                return auth.substring(7).trim();
            }
            URI uri = req.getURI();
            String query = uri.getQuery();
            if (query != null) {
                for (String pair : query.split("&")) {
                    String[] kv = pair.split("=", 2);
                    if (kv.length == 2 && "token".equals(kv[0])) {
                        return kv[1];
                    }
                }
            }
            return null;
        }
    }
}

@Component
class InterviewSocketHandler extends TextWebSocketHandler {

    private final InterviewOrchestratorService orchestrator;
    private final ObjectMapper objectMapper;

    InterviewSocketHandler(InterviewOrchestratorService orchestrator, ObjectMapper objectMapper) {
        this.orchestrator = orchestrator;
        this.objectMapper = objectMapper;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) throws Exception {
        sendEvent(session, "interview.ws_connected", Map.of("status", "ready"));
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) throws Exception {
        AuthenticatedPrincipal principal = (AuthenticatedPrincipal) session.getAttributes().get("principal");
        if (principal == null) {
            session.close(CloseStatus.POLICY_VIOLATION);
            return;
        }

        JsonNode payload = objectMapper.readTree(message.getPayload());
        String type = payload.path("type").asText("");
        if ("ping".equals(type)) {
            sendEvent(session, "pong", Map.of());
            return;
        }

        if ("submit_turn".equals(type)) {
            UUID interviewId = UUID.fromString(payload.path("interviewId").asText());
            String text = payload.path("candidateMessage").asText("");
            String idem = payload.path("idempotencyKey").asText(null);
            String code = payload.path("codeSnippet").asText(null);

            sendEvent(session, "turn.processing", Map.of("interviewId", interviewId));
            InterviewTurnResponse turn = orchestrator.submitTurn(
                    principal.userId(), interviewId, new SubmitTurnRequest(text, idem, code, null)
            );

            // Stream sentence chunks in deterministic sequence order followed by completion event
            String[] sentences = turn.directive().spokenText().split("(?<=[.!?])\\s+");
            for (int i = 0; i < sentences.length; i++) {
                sendEvent(session, "turn.chunk", Map.of(
                        "interviewId", interviewId,
                        "turnId", turn.turnId(),
                        "chunkIndex", i,
                        "text", sentences[i]
                ));
            }
            sendEvent(session, "turn.completed", Map.of("turn", turn));
        }
    }

    private void sendEvent(WebSocketSession session, String eventType, Map<String, Object> data) throws Exception {
        if (!session.isOpen()) return;
        AtomicLong seq = (AtomicLong) session.getAttributes().get("seq");
        Map<String, Object> env = new LinkedHashMap<>();
        env.put("seq", seq != null ? seq.incrementAndGet() : 1L);
        env.put("event", eventType);
        env.put("timestamp", Instant.now().toString());
        env.putAll(data);
        session.sendMessage(new TextMessage(objectMapper.writeValueAsString(env)));
    }
}
