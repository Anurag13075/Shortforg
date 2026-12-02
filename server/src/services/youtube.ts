import { google } from 'googleapis';
import fs from 'fs';
import { CONFIG } from '../config.js';
import { db, ChannelRecord } from '../db/index.js';

export class YouTubeService {
  /**
   * Create an OAuth2 client configured with application credentials
   */
  static getOAuth2Client() {
    if (!CONFIG.GOOGLE_CLIENT_ID || !CONFIG.GOOGLE_CLIENT_SECRET) {
      throw new Error('GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET is missing in .env');
    }

    return new google.auth.OAuth2(
      CONFIG.GOOGLE_CLIENT_ID.trim(),
      CONFIG.GOOGLE_CLIENT_SECRET.trim(),
      CONFIG.GOOGLE_REDIRECT_URI.trim()
    );
  }

  /**
   * Generate Google OAuth authorization URL
   */
  static getAuthUrl(): string {
    const oauth2Client = this.getOAuth2Client();
    const scopes = [
      'https://www.googleapis.com/auth/youtube.upload',
      'https://www.googleapis.com/auth/youtube.readonly',
      'https://www.googleapis.com/auth/userinfo.profile'
    ];

    return oauth2Client.generateAuthUrl({
      access_type: 'offline', // ensures refresh_token is returned
      prompt: 'consent',     // forces consent screen to guarantee refresh_token
      scope: scopes
    });
  }

  /**
   * Handle OAuth callback: exchange code for tokens, fetch channel details, save to SQLite
   */
  static async handleAuthCallback(code: string): Promise<ChannelRecord> {
    const oauth2Client = this.getOAuth2Client();
    const { tokens } = await oauth2Client.getToken(code);
    oauth2Client.setCredentials(tokens);

    if (!tokens.refresh_token) {
      // If refresh token wasn't returned because the app was previously authorized,
      // prompt: 'consent' above ensures it is returned.
      console.warn('Warning: Google did not return a refresh token.');
    }

    // Fetch user channel information
    const youtube = google.youtube({ version: 'v3', auth: oauth2Client });
    const channelRes = await youtube.channels.list({
      part: ['snippet', 'contentDetails'],
      mine: true
    });

    const channelItem = channelRes.data.items?.[0];
    if (!channelItem || !channelItem.id) {
      throw new Error('No YouTube channel found for this Google account.');
    }

    const channelId = channelItem.id;
    const channelTitle = channelItem.snippet?.title || 'YouTube Channel';
    const avatarUrl = channelItem.snippet?.thumbnails?.default?.url || null;

    const now = new Date().toISOString();

    // Check if channel already exists in DB
    const existing = await db.get<ChannelRecord>('SELECT * FROM channels WHERE id = ?', channelId);

    const refreshTokenToSave = tokens.refresh_token || existing?.refresh_token;
    if (!refreshTokenToSave) {
      throw new Error('No refresh token received. Please revoke permissions in Google Account and reconnect.');
    }

    if (existing) {
      await db.run(`
        UPDATE channels
        SET title = ?, avatar_url = ?, refresh_token = ?, access_token = ?, token_expiry = ?, status = 'active', updated_at = ?
        WHERE id = ?
      `,
        channelTitle,
        avatarUrl,
        refreshTokenToSave,
        tokens.access_token || null,
        tokens.expiry_date || null,
        now,
        channelId
      );
    } else {
      await db.run(`
        INSERT INTO channels (id, title, avatar_url, refresh_token, access_token, token_expiry, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?)
      `,
        channelId,
        channelTitle,
        avatarUrl,
        refreshTokenToSave,
        tokens.access_token || null,
        tokens.expiry_date || null,
        now,
        now
      );
    }

    return (await db.get<ChannelRecord>('SELECT * FROM channels WHERE id = ?', channelId))!;
  }

  /**
   * Get an authorized OAuth2 client for a stored channel, refreshing the access token if needed
   */
  static async getAuthenticatedClient(channelId: string) {
    const channel = await db.get<ChannelRecord>('SELECT * FROM channels WHERE id = ?', channelId);
    if (!channel) {
      throw new Error(`Channel with ID ${channelId} not found in database`);
    }

    const oauth2Client = this.getOAuth2Client();
    oauth2Client.setCredentials({
      refresh_token: channel.refresh_token,
      access_token: channel.access_token || undefined,
      expiry_date: channel.token_expiry || undefined
    });

    // Handle token refresh events automatically
    oauth2Client.on('tokens', (newTokens) => {
      const now = new Date().toISOString();
      db.run(`
        UPDATE channels
        SET access_token = COALESCE(?, access_token),
            refresh_token = COALESCE(?, refresh_token),
            token_expiry = COALESCE(?, token_expiry),
            status = 'active',
            updated_at = ?
        WHERE id = ?
      `,
        newTokens.access_token || null,
        newTokens.refresh_token || null,
        newTokens.expiry_date || null,
        now,
        channelId
      ).catch(() => {});
    });

    try {
      await oauth2Client.getAccessToken();
    } catch (err: any) {
      await db.run("UPDATE channels SET status = 'reconnect_needed', updated_at = ? WHERE id = ?", new Date().toISOString(), channelId);
      throw new Error(`Channel ${channel.title} authentication failed: ${err.message}. Reconnect needed.`);
    }

    return oauth2Client;
  }

  /**
   * Read back uploaded video privacyStatus from YouTube to catch unverified-API-project forced private status
   */
  static async verifyUploadedPrivacy(youtube: any, videoId: string, expected: string = 'public'): Promise<{ privacyStatus: string; forcedPrivate: boolean }> {
    try {
      const check = await youtube.videos.list({
        part: ['status'],
        id: [videoId]
      });
      const actual = check.data?.items?.[0]?.status?.privacyStatus || expected;
      return {
        privacyStatus: actual,
        forcedPrivate: expected === 'public' && actual === 'private'
      };
    } catch {
      return { privacyStatus: expected, forcedPrivate: false };
    }
  }

  private static wrapUploadError(err: any): Error {
    const msg = String(err?.message || err || '');
    const reason = err?.errors?.[0]?.reason || err?.response?.data?.error?.errors?.[0]?.reason || '';
    if (reason === 'quotaExceeded' || /quotaExceeded|exceeded.*quota/i.test(msg)) {
      return new Error('YouTube daily API upload quota exceeded (quotaExceeded). Wait for daily quota reset (~midnight PT) or use a separate YouTube Data API project.');
    }
    return err instanceof Error ? err : new Error(msg);
  }

  /**
   * Upload video as YouTube Short with metadata and thumbnail
   */
  static async uploadShort(params: {
    channelId: string;
    videoPath: string;
    thumbnailPath?: string | null;
    title: string;
    caption?: string | null;
    hashtags?: string[] | null;
    aiDisclosure?: boolean;
  }): Promise<{ videoId: string; videoUrl: string; privacyStatus: string; forcedPrivate: boolean }> {
    const { channelId, videoPath, thumbnailPath, title, caption, hashtags, aiDisclosure } = params;

    if (!fs.existsSync(videoPath)) {
      throw new Error(`Video file not found at: ${videoPath}`);
    }

    const auth = await this.getAuthenticatedClient(channelId);
    const youtube = google.youtube({ version: 'v3', auth });

    const tags = Array.isArray(hashtags) ? hashtags.map((h) => h.replace(/^#/, '')) : ['shorts'];
    if (!tags.includes('shorts')) tags.push('shorts');

    const hashtagString = tags.map((t) => `#${t}`).join(' ');
    const shortTitle = title.includes('#Shorts') ? title : `${title} #Shorts`;
    const description = `${caption || title}\n\n${hashtagString}`;

    const videoFileSize = fs.statSync(videoPath).size;
    let res: any;
    try {
      res = await (youtube.videos.insert as any)(
        {
          part: ['snippet', 'status'],
          requestBody: {
            snippet: {
              title: shortTitle.substring(0, 100),
              description,
              tags,
              categoryId: '22'
            },
            status: {
              privacyStatus: 'public',
              selfDeclaredMadeForKids: false,
              ...(aiDisclosure ? { containsSyntheticMedia: true } : {})
            }
          },
          media: {
            body: fs.createReadStream(videoPath)
          }
        },
        {
          maxBodyLength: videoFileSize + 1024 * 1024 * 10,
          maxContentLength: videoFileSize + 1024 * 1024 * 10
        }
      );
    } catch (err: any) {
      throw this.wrapUploadError(err);
    }

    const videoId = res.data.id;
    if (!videoId) {
      throw new Error('YouTube API did not return a video ID upon upload.');
    }

    if (thumbnailPath && fs.existsSync(thumbnailPath)) {
      try {
        await youtube.thumbnails.set({
          videoId,
          media: {
            mimeType: 'image/jpeg',
            body: fs.createReadStream(thumbnailPath)
          }
        });
      } catch (thumbErr: any) {
        console.warn(`Could not upload custom thumbnail for video ${videoId}: ${thumbErr.message}`);
      }
    }

    const privacyCheck = await this.verifyUploadedPrivacy(youtube, videoId, 'public');

    return {
      videoId,
      videoUrl: `https://youtube.com/shorts/${videoId}`,
      privacyStatus: privacyCheck.privacyStatus,
      forcedPrivate: privacyCheck.forcedPrivate
    };
  }

  /**
   * Upload 16:9 widescreen Long-Form video with description chapters and custom 16:9 thumbnail
   */
  static async uploadLongformVideo(params: {
    channelId: string;
    videoPath: string;
    thumbnailPath?: string | null;
    title: string;
    description: string;
    tags?: string[] | null;
    aiDisclosure?: boolean;
  }): Promise<{ videoId: string; videoUrl: string; privacyStatus: string; forcedPrivate: boolean }> {
    const { channelId, videoPath, thumbnailPath, title, description, tags, aiDisclosure } = params;

    if (!fs.existsSync(videoPath)) {
      throw new Error(`Video file not found at: ${videoPath}`);
    }

    const auth = await this.getAuthenticatedClient(channelId);
    const youtube = google.youtube({ version: 'v3', auth });

    const finalTags = Array.isArray(tags) && tags.length > 0
      ? tags.map((t) => t.replace(/^#/, ''))
      : ['Psychology', 'SelfImprovement', 'AnimatedStory', 'HumanBehavior', 'Explainer'];

    const videoFileSize = fs.statSync(videoPath).size;

    let res: any;
    try {
      res = await (youtube.videos.insert as any)(
        {
          part: ['snippet', 'status'],
          requestBody: {
            snippet: {
              title: title.substring(0, 100),
              description: description || title,
              tags: finalTags,
              categoryId: '20'
            },
            status: {
              privacyStatus: 'public',
              selfDeclaredMadeForKids: false,
              ...(aiDisclosure ? { containsSyntheticMedia: true } : {})
            }
          },
          media: {
            body: fs.createReadStream(videoPath)
          }
        },
        {
          maxBodyLength: videoFileSize + 1024 * 1024 * 25,
          maxContentLength: videoFileSize + 1024 * 1024 * 25
        }
      );
    } catch (err: any) {
      throw this.wrapUploadError(err);
    }

    const videoId = res.data.id;
    if (!videoId) {
      throw new Error('YouTube API did not return a video ID upon long-form upload.');
    }

    if (thumbnailPath && fs.existsSync(thumbnailPath)) {
      try {
        await youtube.thumbnails.set({
          videoId,
          media: {
            mimeType: 'image/jpeg',
            body: fs.createReadStream(thumbnailPath)
          }
        });
      } catch (thumbErr: any) {
        console.warn(`Could not upload custom thumbnail for long-form video ${videoId}: ${thumbErr.message}`);
      }
    }

    const privacyCheck = await this.verifyUploadedPrivacy(youtube, videoId, 'public');

    return {
      videoId,
      videoUrl: `https://youtube.com/watch?v=${videoId}`,
      privacyStatus: privacyCheck.privacyStatus,
      forcedPrivate: privacyCheck.forcedPrivate
    };
  }
}
