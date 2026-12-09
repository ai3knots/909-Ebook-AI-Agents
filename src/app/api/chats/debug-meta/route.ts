import { NextResponse } from 'next/server';
import axios from 'axios';
import connectDB from '@/lib/mongodb';
import ChatLogModel from '@/models/ChatLog';
import LeadModel from '@/models/Lead';
import { requireDebugRoute } from '@/lib/routeGuards';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
    const blocked = requireDebugRoute();
    if (blocked) return blocked;

    const { searchParams } = new URL(request.url);
    const psid = searchParams.get('psid') || '28856855950599190';
    const token = process.env.META_API;

    await connectDB();
    const chat = await ChatLogModel.findOne({ senderPsid: psid }).lean();
    const lead = await LeadModel.findOne({ senderPsid: psid }).lean();

    let metaResponse: any = null;
    let metaError: any = null;

    try {
        const url = `https://graph.facebook.com/v21.0/${psid}?fields=first_name,last_name,name,profile_pic&access_token=${token}`;
        const res = await axios.get(url, { timeout: 8000 });
        metaResponse = res.data;
    } catch (err: any) {
        metaError = err.response?.data || err.message;
    }

    // Also test with fields=name
    let metaSimpleResponse: any = null;
    let metaSimpleError: any = null;
    try {
        const url2 = `https://graph.facebook.com/v21.0/${psid}?fields=name,profile_pic&access_token=${token}`;
        const res2 = await axios.get(url2, { timeout: 8000 });
        metaSimpleResponse = res2.data;
    } catch (err: any) {
        metaSimpleError = err.response?.data || err.message;
    }

    // Also check /me to see what Page this token actually belongs to!
    let tokenInfo: any = null;
    let tokenError: any = null;
    try {
        const meRes = await axios.get(`https://graph.facebook.com/v21.0/me?access_token=${token}`);
        tokenInfo = meRes.data;
    } catch (err: any) {
        tokenError = err.response?.data || err.message;
    }

    return NextResponse.json({
        psid,
        tokenPrefix: token ? `${token.slice(0, 15)}...${token.slice(-10)}` : 'MISSING',
        tokenInfo,
        tokenError,
        metaResponse,
        metaError,
        metaSimpleResponse,
        metaSimpleError,
        dbChat: chat ? { _id: chat._id, leadId: chat.leadId, rawVisitor: chat.rawWebhookPayload?.visitor } : null,
        dbLead: lead ? { _id: lead._id, firstName: lead.firstName, lastName: lead.lastName } : null,
    });
}
