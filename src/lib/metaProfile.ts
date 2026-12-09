import axios from 'axios';
import connectDB from '@/lib/mongodb';
import LeadModel, { ILead } from '@/models/Lead';
import ChatLogModel from '@/models/ChatLog';

export interface MetaUserProfile {
  firstName: string;
  lastName: string;
  fullName: string;
  profilePic?: string;
  username?: string;
  platform: 'messenger' | 'instagram';
}

// In-memory cache to prevent spamming Meta Graph API on every chat message
const profileCache = new Map<string, { profile: MetaUserProfile | null; timestamp: number }>();
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

/**
 * Queries Meta Graph API to fetch user profile details (name, username, profile picture).
 * Supports both Facebook Messenger (PSID) and Instagram Direct (IGSID).
 */
export async function fetchMetaProfile(
  psid: string,
  platform: 'messenger' | 'instagram' | 'web' = 'messenger'
): Promise<MetaUserProfile | null> {
  if (platform === 'web' || !psid || psid.startsWith('web_') || psid.startsWith('visitor_') || psid.startsWith('c2c_test') || psid.startsWith('test_')) {
    return null;
  }

  // Check cache
  const cached = profileCache.get(psid);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return cached.profile;
  }

  const isInstagram = platform === 'instagram';
  const token = isInstagram ? (process.env.INSTAGRAM_META_API || process.env.META_API) : process.env.META_API;

  if (!token) {
    console.warn(`⚠️ [Meta Profile] Missing access token for ${platform}. Cannot query profile for PSID: ${psid}`);
    return null;
  }

  try {
    if (isInstagram) {
      // Instagram Graph query
      const isIgDomain = token.startsWith('IG');
      const url = isIgDomain
        ? `https://graph.instagram.com/v21.0/${psid}?fields=name,username,profile_pic&access_token=${token}`
        : `https://graph.facebook.com/v21.0/${psid}?fields=name,username,profile_pic&access_token=${token}`;

      console.log(`🔍 [Meta Profile] Fetching Instagram profile for IGSID: ${psid}`);
      const res = await axios.get(url, { timeout: 6000 });
      const data = res.data;

      if (data && (data.name || data.username)) {
        const rawName = (data.name || data.username || 'Instagram User').trim();
        const parts = rawName.split(' ');
        const firstName = parts[0] || 'Instagram';
        const lastName = parts.slice(1).join(' ') || '';

        const profile: MetaUserProfile = {
          firstName,
          lastName,
          fullName: data.name || (data.username ? `@${data.username}` : rawName),
          username: data.username,
          profilePic: data.profile_pic,
          platform: 'instagram',
        };

        console.log(`✅ [Meta Profile] Retrieved Instagram Profile for ${psid}: "${profile.fullName}"`);
        profileCache.set(psid, { profile, timestamp: Date.now() });
        return profile;
      }
    } else {
      // Facebook Messenger PSID query:
      // In Meta Graph API, PSID fields are first_name, last_name, profile_pic
      let data: any = null;
      try {
        const url = `https://graph.facebook.com/v21.0/${psid}?fields=first_name,last_name,profile_pic&access_token=${token}`;
        const res = await axios.get(url, { timeout: 6000 });
        data = res.data;
      } catch (innerErr: any) {
        // Fallback to name,profile_pic
        try {
          const urlSimple = `https://graph.facebook.com/v21.0/${psid}?fields=name,profile_pic&access_token=${token}`;
          const resSimple = await axios.get(urlSimple, { timeout: 6000 });
          data = resSimple.data;
        } catch {
          throw innerErr;
        }
      }

      if (data && (data.first_name || data.name)) {
        const firstName = (data.first_name || data.name?.split(' ')[0] || 'Author').trim();
        const lastName = (data.last_name || data.name?.split(' ').slice(1).join(' ') || '').trim();
        const fullName = (data.name || `${firstName} ${lastName}`).trim();

        const profile: MetaUserProfile = {
          firstName,
          lastName,
          fullName,
          profilePic: data.profile_pic,
          platform: 'messenger',
        };

        console.log(`✅ [Meta Profile] Retrieved Facebook Profile for ${psid}: "${profile.fullName}"`);
        profileCache.set(psid, { profile, timestamp: Date.now() });
        return profile;
      }
    }
  } catch (err: any) {
    const errorMsg = err.response?.data?.error?.message || err.message;
    // Silent warn: do not spam logs if user has not interacted with page or standard access restricts PSID
    console.warn(`ℹ️ [Meta Profile] Graph API query for ${psid} (${platform}): ${errorMsg}`);
  }

  // Cache failure for 10 minutes to avoid re-querying dead or restricted PSIDs
  profileCache.set(psid, { profile: null, timestamp: Date.now() - (CACHE_TTL_MS - 10 * 60 * 1000) });
  return null;
}

/**
 * Finds or automatically creates a Lead record from an incoming Facebook or Instagram message.
 * Grabs the author's real name and profile picture from Meta and links it to the active ChatLog.
 */
export async function findOrCreateSocialLead(options: {
  senderPsid: string;
  platform: 'messenger' | 'instagram';
  initialMessage?: string;
  chatLogId?: string;
}): Promise<{ lead: ILead | null; profile: MetaUserProfile | null }> {
  const { senderPsid, platform, initialMessage, chatLogId } = options;
  if (!senderPsid) return { lead: null, profile: null };

  try {
    await connectDB();

    // 1. Fetch real user profile from Meta
    const profile = await fetchMetaProfile(senderPsid, platform);

    // 2. Check if a Lead already exists for this senderPsid
    let lead = await LeadModel.findOne({ senderPsid });

    // Fallback: If chatLog has a linked lead, check that
    if (!lead && chatLogId) {
      const chatLog = await ChatLogModel.findById(chatLogId).select('leadId').lean();
      if (chatLog?.leadId) {
        lead = await LeadModel.findById(chatLog.leadId);
      }
    }

    // Default fallback names
    const defaultFirst = platform === 'instagram' ? 'Instagram Author' : 'Facebook Author';
    const resolvedFirst = profile?.firstName || profile?.username || defaultFirst;
    const resolvedLast = profile?.lastName || '';
    const hasRealProfile = Boolean(profile && profile.fullName && !profile.fullName.includes('User'));

    if (lead) {
      let isChanged = false;
      // Upgrade generic names with real Meta profile name if available
      if (
        profile &&
        (lead.firstName === 'Author' ||
          lead.firstName.startsWith('Facebook') ||
          lead.firstName.startsWith('Instagram') ||
          lead.firstName.startsWith('Social') ||
          !lead.firstName)
      ) {
        lead.firstName = resolvedFirst;
        lead.lastName = resolvedLast;
        isChanged = true;
      }

      if (profile?.profilePic && !lead.profilePic) {
        lead.profilePic = profile.profilePic;
        isChanged = true;
      }
      if (profile?.username && !lead.socialUsername) {
        lead.socialUsername = profile.username;
        isChanged = true;
      }
      if (!lead.senderPsid) {
        lead.senderPsid = senderPsid;
        isChanged = true;
      }

      if (isChanged) {
        await lead.save();
        console.log(`🔄 [Social Lead] Updated Lead with Meta profile: ${lead.firstName} ${lead.lastName} (${lead._id})`);
      }
    } else if (hasRealProfile) {
      // 3. Create a brand new Lead record ONLY if Meta returned a legitimate real profile name
      lead = await LeadModel.create({
        firstName: resolvedFirst,
        lastName: resolvedLast,
        phoneNumber: 'Pending (Social Chat)',
        senderPsid,
        profilePic: profile?.profilePic,
        socialUsername: profile?.username,
        source: platform === 'instagram' ? 'Instagram Direct' : 'Facebook Messenger',
        status: 'new',
        callStatus: 'pending',
        context: `Inquiry started on ${platform === 'instagram' ? 'Instagram Direct' : 'Facebook Messenger'}${
          initialMessage ? `: "${initialMessage.slice(0, 200)}"` : ''
        }`,
      });

      console.log(
        `⭐ [Social Lead] Auto-created new Lead from ${platform}: "${lead.firstName} ${lead.lastName}" (${lead._id})`
      );
    }

    // 4. Ensure the ChatLog is linked to this lead and visitor metadata is updated
    if (chatLogId) {
      const updateData: any = {};
      if (lead) {
        updateData.leadId = lead._id;
      }
      if (profile) {
        updateData['rawWebhookPayload.visitor'] = {
          name: profile.fullName,
          firstName: profile.firstName,
          lastName: profile.lastName,
          username: profile.username,
          profilePic: profile.profilePic,
          platform,
          psid: senderPsid,
        };
      }

      if (Object.keys(updateData).length > 0) {
        await ChatLogModel.findByIdAndUpdate(chatLogId, { $set: updateData });
      }
    }

    return { lead, profile };
  } catch (error: any) {
    console.error(`❌ [Social Lead] Error in findOrCreateSocialLead:`, error.message);
    return { lead: null, profile: null };
  }
}
