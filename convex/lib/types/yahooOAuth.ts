export type YahooTokens = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
};

export type YahooLeague = { key: string; name: string; season: string | null };
