import { sanitizeErrorMessage } from './authAndSecurity.ts';

export interface TavusProviderConfig {
  apiKey?: string;
  apiBaseUrl?: string;
  femaleReplicaId?: string;
  femalePersonaId?: string;
  maleReplicaId?: string;
  malePersonaId?: string;
  webhookCallbackUrl?: string;
  maxCallDurationSeconds?: number;
  fetchImpl?: typeof fetch;
}

export interface TavusConfigurationStatus {
  configured: boolean;
  missingEnvVars: string[];
  replicaId?: string;
  personaId?: string;
}

export interface TavusConversationCreateInput {
  interviewId: string;
  avatarGender: 'female' | 'male';
  personaName: string;
  language: string;
  conversationalContext?: string;
}

export interface TavusConversationCreateResult {
  conversationId: string;
  conversationUrl: string;
  replicaId: string;
  personaId: string;
  status: string;
}

/**
 * Official Tavus Conversational Video Interface (CVI — Phoenix-3) Backend Client.
 *
 * Security Guarantees:
 * - Reads `TAVUS_API_KEY` ONLY on the Node.js backend — NEVER exposed to frontend bundles.
 * - Sets `properties.enable_recording = false` by default for candidate privacy compliance.
 * - Sanitizes any upstream errors before surfacing them.
 */
export class TavusProviderClient {
  private readonly apiKey: string;
  private readonly apiBaseUrl: string;
  private readonly femaleReplicaId: string;
  private readonly femalePersonaId: string;
  private readonly maleReplicaId: string;
  private readonly malePersonaId: string;
  private readonly webhookCallbackUrl: string;
  private readonly maxCallDurationSeconds: number;
  private readonly fetchImpl: typeof fetch;

  constructor(config: TavusProviderConfig = {}) {
    this.apiKey = (config.apiKey ?? process.env.TAVUS_API_KEY ?? '').trim();
    this.apiBaseUrl = (
      config.apiBaseUrl ??
      process.env.TAVUS_API_BASE_URL ??
      'https://tavusapi.com/v2'
    )
      .trim()
      .replace(/\/+$/, '');
    this.femaleReplicaId = (
      config.femaleReplicaId ??
      process.env.TAVUS_FEMALE_REPLICA_ID ??
      ''
    ).trim();
    this.femalePersonaId = (
      config.femalePersonaId ??
      process.env.TAVUS_FEMALE_PERSONA_ID ??
      ''
    ).trim();
    this.maleReplicaId = (
      config.maleReplicaId ??
      process.env.TAVUS_MALE_REPLICA_ID ??
      ''
    ).trim();
    this.malePersonaId = (
      config.malePersonaId ??
      process.env.TAVUS_MALE_PERSONA_ID ??
      ''
    ).trim();
    this.webhookCallbackUrl = (
      config.webhookCallbackUrl ??
      process.env.TAVUS_WEBHOOK_CALLBACK_URL ??
      ''
    ).trim();
    this.maxCallDurationSeconds = config.maxCallDurationSeconds ?? 3600;
    this.fetchImpl = config.fetchImpl ?? globalThis.fetch.bind(globalThis);
  }

  getConfigurationStatus(avatarGender: 'female' | 'male' = 'female'): TavusConfigurationStatus {
    const missingEnvVars: string[] = [];
    if (!this.apiKey) missingEnvVars.push('TAVUS_API_KEY');

    const replicaId = avatarGender === 'female' ? this.femaleReplicaId : this.maleReplicaId;
    const personaId = avatarGender === 'female' ? this.femalePersonaId : this.malePersonaId;

    if (!replicaId) {
      missingEnvVars.push(
        avatarGender === 'female' ? 'TAVUS_FEMALE_REPLICA_ID' : 'TAVUS_MALE_REPLICA_ID'
      );
    }
    if (!personaId) {
      missingEnvVars.push(
        avatarGender === 'female' ? 'TAVUS_FEMALE_PERSONA_ID' : 'TAVUS_MALE_PERSONA_ID'
      );
    }

    return {
      configured: missingEnvVars.length === 0,
      missingEnvVars,
      replicaId: replicaId || undefined,
      personaId: personaId || undefined,
    };
  }

  async createConversation(
    input: TavusConversationCreateInput
  ): Promise<TavusConversationCreateResult> {
    const status = this.getConfigurationStatus(input.avatarGender);
    if (!status.configured || !status.replicaId || !status.personaId) {
      throw new Error(
        `Tavus CVI provider is not configured. Missing environment variables: ${status.missingEnvVars.join(', ')}`
      );
    }

    const requestBody: Record<string, unknown> = {
      replica_id: status.replicaId,
      persona_id: status.personaId,
      conversation_name: `InterviewPilot-${input.interviewId}`,
      conversational_context:
        input.conversationalContext ??
        `You are ${input.personaName}, a calm, respectful Senior Technical Interviewer conducting a real-time 1-on-1 mock interview. Speak strictly what InterviewPilot sends via conversation.echo.`,
      custom_greeting: '',
      properties: {
        enable_recording: false,
        enable_closed_captions: false,
        max_call_duration: this.maxCallDurationSeconds,
        participant_left_timeout: 60,
        participant_absent_timeout: 120,
        language: input.language.toLowerCase().startsWith('en') ? 'english' : input.language,
      },
    };

    if (this.webhookCallbackUrl) {
      requestBody.callback_url = this.webhookCallbackUrl.replace(
        ':interviewId',
        encodeURIComponent(input.interviewId)
      );
    }

    const response = await this.fetchImpl(`${this.apiBaseUrl}/conversations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': this.apiKey,
      },
      body: JSON.stringify(requestBody),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(
        sanitizeErrorMessage(
          `Tavus createConversation failed (HTTP ${response.status}): ${errText.slice(0, 240)}`,
          [this.apiKey]
        )
      );
    }

    const data = (await response.json()) as {
      conversation_id?: string;
      conversation_url?: string;
      status?: string;
    };

    if (!data.conversation_id || !data.conversation_url) {
      throw new Error('Tavus API returned an incomplete conversation payload (missing conversation_id or conversation_url).');
    }

    return {
      conversationId: data.conversation_id,
      conversationUrl: data.conversation_url,
      replicaId: status.replicaId,
      personaId: status.personaId,
      status: data.status ?? 'active',
    };
  }

  async endConversation(conversationId: string): Promise<boolean> {
    if (!this.apiKey || !conversationId) return false;

    let ended = false;
    try {
      const endRes = await this.fetchImpl(
        `${this.apiBaseUrl}/conversations/${encodeURIComponent(conversationId)}/end`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': this.apiKey,
          },
        }
      );
      if (endRes.ok) {
        ended = true;
      }
    } catch {
      // Fallback to DELETE endpoint
    }

    try {
      const delRes = await this.fetchImpl(
        `${this.apiBaseUrl}/conversations/${encodeURIComponent(conversationId)}`,
        {
          method: 'DELETE',
          headers: {
            'x-api-key': this.apiKey,
          },
        }
      );
      if (delRes.ok) {
        ended = true;
      }
    } catch {
      // Ignore cleanup transport error if already ended
    }

    return ended;
  }
}
