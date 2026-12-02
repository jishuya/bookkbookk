export const socialProviders = {
  kakao: {
    label: "카카오",
    clientIdKey: "KAKAO_REST_API_KEY",
    authorize: "https://kauth.kakao.com/oauth/authorize",
    token: "https://kauth.kakao.com/oauth/token",
    identity: "https://kapi.kakao.com/v2/user/me",
  },
  naver: {
    label: "네이버",
    clientIdKey: "NAVER_CLIENT_ID",
    authorize: "https://nid.naver.com/oauth2.0/authorize",
    token: "https://nid.naver.com/oauth2.0/token",
    identity: "https://openapi.naver.com/v1/nid/me",
  },
  google: {
    label: "Google",
    clientIdKey: "GOOGLE_CLIENT_ID",
    authorize: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    identity: "https://openidconnect.googleapis.com/v1/userinfo",
  },
};

export type SocialProvider = keyof typeof socialProviders;
type Credentials = { clientId: string; clientSecret: string };
export type SocialConfig = Partial<Record<SocialProvider, Credentials>>;

export const providerNames = Object.keys(socialProviders) as SocialProvider[];

export function socialConfig(): SocialConfig {
  const settings: SocialConfig = {};
  for (const provider of providerNames) {
    const { clientIdKey } = socialProviders[provider];
    const secretKey = `${provider.toUpperCase()}_CLIENT_SECRET`;
    const clientId = process.env[clientIdKey]?.trim() ?? "";
    const clientSecret = process.env[secretKey]?.trim() ?? "";
    if (!clientId && !clientSecret) continue;
    if (!clientId || !clientSecret) throw new Error(`${clientIdKey}와 ${secretKey}을 함께 설정하세요.`);
    settings[provider] = { clientId, clientSecret };
  }
  return settings;
}

export async function socialIdentity(provider: SocialProvider, credentials: Credentials, redirectUri: string,
  code: string, state: string, verifier: string) {
  const endpoints = socialProviders[provider];
  const body = new URLSearchParams({
    grant_type: "authorization_code", client_id: credentials.clientId, client_secret: credentials.clientSecret,
    redirect_uri: redirectUri, code,
  });
  if (provider === "naver") body.set("state", state);
  if (provider === "google") body.set("code_verifier", verifier);

  const token = await fetch(endpoints.token, {
    method: "POST", body, redirect: "error", signal: AbortSignal.timeout(8000),
  });
  if (!token.ok) throw new Error("Social token request failed");
  const { access_token } = await token.json();
  if (typeof access_token !== "string" || !access_token) throw new Error("Missing social access token");

  const identityUrl = new URL(endpoints.identity);
  if (provider === "kakao") identityUrl.searchParams.set("property_keys", JSON.stringify(["kakao_account.profile"]));
  const identity = await fetch(identityUrl.href, {
    headers: { Authorization: `Bearer ${access_token}` },
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });
  if (!identity.ok) throw new Error("Social identity request failed");

  let subject: unknown;
  let nickname: unknown;
  if (provider === "kakao") {
    // Preserve the exact digits of the 64-bit Kakao ID.
    const data = JSON.parse(await identity.text(), (key, value, context?: { source?: string }) =>
      key === "id" && typeof value === "number" ? context?.source : value);
    subject = data?.id;
    nickname = data?.kakao_account?.profile?.nickname;
    if (typeof subject !== "string" || !/^[1-9][0-9]{0,18}$/.test(subject) || BigInt(subject) > 9223372036854775807n) {
      throw new Error("Invalid Kakao account ID");
    }
  } else {
    const data = await identity.json();
    if (provider === "naver") {
      if (data?.resultcode !== "00") throw new Error("Naver profile request failed");
      subject = data.response?.id;
      nickname = data.response?.nickname;
    } else {
      subject = data?.sub;
      nickname = data?.name;
    }
  }
  if (typeof subject !== "string" || !subject.trim() || subject.length > 255) throw new Error("Invalid social account ID");
  return { subject, nickname: typeof nickname === "string" ? nickname.trim() : undefined };
}
