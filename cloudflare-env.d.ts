declare namespace Cloudflare {
  interface Env {
    RIOT_API_KEY?: string;
    GOOGLE_CLIENT_ID?: string;
    GOOGLE_CLIENT_SECRET?: string;
    AUTH_SECRET?: string;
    AUTH_ORIGIN?: string;
    DB?: D1Database;
    BUCKET?: R2Bucket;
  }
}
