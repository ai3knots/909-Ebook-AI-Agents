# 🚀 Live Chat API — Complete External Integration Guide

This guide provides all technical specifications, API schemas, and ready-to-use code samples for integrating your **separate application** with the **Live Chat API (Emma AI & CRM Engine)**.

---

## 📌 1. Architecture Overview

```
┌─────────────────────────────────┐
│   Your Separate Application     │
│   (Web, Mobile, Portal, Widget) │
└──────────────┬──────────────────┘
               │
               │ HTTP / JSON (Full CORS: *)
               ▼
┌─────────────────────────────────┐
│     Next.js Live Chat API       │
│     `/api/live-chat`            │
└──────┬──────────────────┬───────┘
       │                  │
       ▼                  ▼
┌──────────────┐   ┌─────────────────────────────┐
│   Emma AI    │   │         MongoDB CRM         │
│  (LangGraph) │   │  - Auto Lead Generation     │
└──────────────┘   │  - Chat History Persistence │
                   │  - Human Consultant Takeover│
                   └─────────────────────────────┘
```

### Key Highlights
- **Universal CORS Enabled**: Can be called directly from browser frontends, mobile apps, or backend servers (`Access-Control-Allow-Origin: *`).
- **Two-Way Hybrid Support**: Interacts with **Emma AI** automatically and seamlessly shifts to **Human Consultant Takeover** when an admin intervenes in the CRM.
- **Automated CRM Lead Ingestion**: Sending visitor contact info automatically creates/links a validated Lead in the CRM.

---

## 🌐 2. Base URLs & Endpoints

| Environment | Base URL | Full Live Chat Endpoint |
| :--- | :--- | :--- |
| **Production / Staging** | `https://next-js-eleven-labs-voiceagent-5tj62igi7.vercel.app` | `https://next-js-eleven-labs-voiceagent-5tj62igi7.vercel.app/api/live-chat` |
| **Local Development** | `http://localhost:3000` | `http://localhost:3000/api/live-chat` |

---

## 📡 3. API Reference

### 3.1. Send Message (Inbound)
Sends the visitor's message to Emma AI and persists the turn in the CRM thread.

- **Method**: `POST`
- **Endpoint**: `/api/live-chat`
- **Headers**:
  ```http
  Content-Type: application/json
  ```

#### Request Body Schema
```json
{
  "sessionId": "usr_session_987654321",
  "message": "Hi, I have a 70,000-word fantasy book ready for publishing.",
  "platform": "web",
  "chatType": "Live",
  "visitor": {
    "name": "Jane Doe",
    "email": "jane.doe@example.com",
    "phone": "+1 404-555-0123",
    "bookTopic": "High Fantasy / Adventure",
    "writingStage": "Completed Manuscript"
  },
  "metadata": {
    "appId": "author_portal_v2",
    "pageUrl": "https://yourapp.com/pricing",
    "pageTitle": "Publishing Packages & Pricing",
    "referrer": "https://google.com"
  }
}
```

#### Field Breakdown
| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `sessionId` | `string` | **Yes** | Persistent unique identifier for the visitor device/session (e.g. `visitor_1729080000_abc`). |
| `message` | `string` | **Yes** | The text message sent by the visitor (aliases: `text`, `userMessage`). |
| `platform` | `string` | No | Defaults to `"web"`. Identifier for channel source. |
| `chatType` | `string` | No | Defaults to `"Live"`. |
| `visitor.name` | `string` | No | Visitor full name. Used for greeting and Lead record creation. |
| `visitor.email` | `string` | No | Visitor email address. Validated and linked to CRM Lead. |
| `visitor.phone` | `string` | No | Visitor phone number. Auto-cleans and links to CRM Lead. |
| `visitor.bookTopic`| `string`| No | Genre/Topic of the manuscript or book. |
| `visitor.writingStage`| `string`| No | e.g., `"Idea"`, `"Draft"`, `"Completed Manuscript"`. |
| `metadata.appId` | `string` | No | Your app's identifier (e.g. `"mobile_ios"`, `"landing_page"`). |
| `metadata.pageUrl` | `string` | No | URL of the page where visitor is chatting. |
| `metadata.pageTitle`| `string`| No | Browser title of the visitor page. |

---

#### Response Scenarios

##### Scenario A: Emma AI Responded Normally
```json
{
  "success": true,
  "sessionId": "usr_session_987654321",
  "chatLogId": "67123abcd45678ef01234567",
  "agentEnabled": true,
  "humanTakeover": false,
  "conversationStage": "INITIAL_ENGAGEMENT",
  "reply": "Hello Jane! It's fantastic to meet you. High Fantasy is one of our favorite genres. What are your primary goals for this book?",
  "replies": [
    "Hello Jane! It's fantastic to meet you. High Fantasy is one of our favorite genres. What are your primary goals for this book?"
  ],
  "leadCaptured": true,
  "timestamp": "2026-10-16T13:00:00.000Z"
}
```

##### Scenario B: Human Admin Took Over (Bot Paused)
When a CRM human consultant steps in to talk directly with the client:
```json
{
  "success": true,
  "sessionId": "usr_session_987654321",
  "chatLogId": "67123abcd45678ef01234567",
  "agentEnabled": false,
  "humanTakeover": true,
  "conversationStage": "CLOSING",
  "reply": "Your message has been received by our Senior Publishing Consultant. A team member is reviewing your project and will reply right here momentarily.",
  "replies": [
    "Your message has been received by our Senior Publishing Consultant. A team member is reviewing your project and will reply right here momentarily."
  ],
  "leadCaptured": true,
  "timestamp": "2026-10-16T13:00:00.000Z"
}
```

---

### 3.2. Fetch Message History & Real-Time Sync (Polling)
Fetches all messages in the conversation, current bot state, and consultant replies from the CRM.

- **Method**: `GET`
- **Endpoint**: `/api/live-chat?sessionId={sessionId}`
- **Optional Query Param**: `&since={isoTimestamp}` (Filter only messages created after this time)

#### Example Request
```http
GET /api/live-chat?sessionId=usr_session_987654321 HTTP/1.1
Host: next-js-eleven-labs-voiceagent-5tj62igi7.vercel.app
```

#### Example Response
```json
{
  "success": true,
  "exists": true,
  "sessionId": "usr_session_987654321",
  "chatId": "67123abcd45678ef01234567",
  "platform": "web",
  "chatType": "Live",
  "chatStatus": "ongoing",
  "agentEnabled": true,
  "globalEmmaEnabled": true,
  "humanTakeover": false,
  "conversationStage": "INITIAL_ENGAGEMENT",
  "visitor": {
    "name": "Jane Doe",
    "email": "jane.doe@example.com",
    "phone": "+1 404-555-0123",
    "bookTopic": "High Fantasy / Adventure"
  },
  "tracking": {
    "pageUrl": "https://yourapp.com/pricing",
    "pageTitle": "Publishing Packages & Pricing",
    "appId": "author_portal_v2"
  },
  "updatedAt": "2026-10-16T13:01:25.000Z",
  "messages": [
    {
      "id": "msg_1729080000000_0",
      "role": "user",
      "text": "Hi, I have a 70,000-word fantasy book ready for publishing.",
      "sender": "Jane Doe",
      "timestamp": "09:00 AM",
      "isoTimestamp": "2026-10-16T13:00:00.000Z"
    },
    {
      "id": "msg_1729080005000_1",
      "role": "agent",
      "text": "Hello Jane! It's fantastic to meet you. High Fantasy is one of our favorite genres. What are your primary goals for this book?",
      "sender": "Emma (MPH Advisor)",
      "timestamp": "09:00 AM",
      "isoTimestamp": "2026-10-16T13:00:05.000Z"
    },
    {
      "id": "msg_1729080060000_2",
      "role": "admin",
      "text": "Hello Jane, Elizabeth here from Senior Publishing! I took a look at your manuscript topic and can offer you our customized distribution plan.",
      "sender": "Senior Publishing Consultant",
      "timestamp": "09:01 AM",
      "isoTimestamp": "2026-10-16T13:01:00.000Z"
    }
  ]
}
```

#### Message Roles
- **`role: "user"`**: The visitor in your application.
- **`role: "agent"`**: Emma AI automated responses.
- **`role: "admin"`**: Human Consultant who sent a reply directly from the CRM portal.

---

## 💻 4. Code Integration Examples

### Example 1: Universal Vanilla JavaScript Client (Copy & Paste)

Use this lightweight integration helper in any standard website, HTML page, or framework.

```javascript
class LiveChatClient {
  constructor(options = {}) {
    this.apiUrl = options.apiUrl || "https://next-js-eleven-labs-voiceagent-5tj62igi7.vercel.app/api/live-chat";
    this.pollIntervalMs = options.pollIntervalMs || 3500;
    this.sessionId = this._getOrCreateSessionId();
    this.visitor = options.visitor || {};
    this.metadata = options.metadata || { appId: "external_web", pageUrl: window.location.href };
    this.onMessagesUpdated = options.onMessagesUpdated || (() => {});
    this.onTakeoverChanged = options.onTakeoverChanged || (() => {});
    this.pollTimer = null;
  }

  _getOrCreateSessionId() {
    let id = localStorage.getItem("livechat_session_id");
    if (!id) {
      id = "ext_user_" + Date.now() + "_" + Math.random().toString(36).substring(2, 8);
      localStorage.setItem("livechat_session_id", id);
    }
    return id;
  }

  // Update visitor contact details on the fly
  setVisitor(visitorDetails) {
    this.visitor = { ...this.visitor, ...visitorDetails };
  }

  // Send a message
  async sendMessage(text) {
    if (!text || !text.trim()) return;

    const payload = {
      sessionId: this.sessionId,
      message: text.trim(),
      visitor: this.visitor,
      metadata: {
        ...this.metadata,
        pageUrl: window.location.href,
        pageTitle: document.title,
      }
    };

    const res = await fetch(this.apiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    const data = await res.json();
    // Fetch latest thread immediately after sending
    await this.fetchMessages();
    return data;
  }

  // Fetch conversation messages
  async fetchMessages() {
    try {
      const url = `${this.apiUrl}?sessionId=${encodeURIComponent(this.sessionId)}`;
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) return;

      const data = await res.json();
      if (data.success) {
        this.onMessagesUpdated(data.messages || []);
        this.onTakeoverChanged(data.humanTakeover);
      }
    } catch (err) {
      console.warn("[LiveChat] Fetch error:", err);
    }
  }

  // Start polling for human admin replies
  startPolling() {
    if (this.pollTimer) return;
    this.fetchMessages();
    this.pollTimer = setInterval(() => {
      // Pause polling if user switched tabs
      if (document.hidden) return;
      this.fetchMessages();
    }, this.pollIntervalMs);
  }

  // Stop polling
  stopPolling() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }
}

// === Usage Example ===
const chat = new LiveChatClient({
  visitor: {
    name: "Arthur Pendelton",
    email: "arthur@example.com",
    phone: "+1 404-555-0199"
  },
  onMessagesUpdated: (messages) => {
    console.log("Updated messages thread:", messages);
  },
  onTakeoverChanged: (isHuman) => {
    if (isHuman) console.log("👨‍💼 A human consultant has joined the chat!");
  }
});

// Start listening for messages
chat.startPolling();

// Send visitor text
// chat.sendMessage("Hello! I want to publish my memoir.");
```

---

### Example 2: React / Next.js Hook (`useLiveChat.ts`)

```typescript
import { useState, useEffect, useRef, useCallback } from 'react';

export interface ChatMessage {
  id: string;
  role: 'user' | 'agent' | 'admin';
  text: string;
  sender: string;
  timestamp: string;
  isoTimestamp?: string;
}

interface UseLiveChatProps {
  apiUrl?: string;
  pollInterval?: number;
  visitor?: {
    name?: string;
    email?: string;
    phone?: string;
    bookTopic?: string;
  };
}

export function useLiveChat({
  apiUrl = 'https://next-js-eleven-labs-voiceagent-5tj62igi7.vercel.app/api/live-chat',
  pollInterval = 3500,
  visitor = {},
}: UseLiveChatProps = {}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [humanTakeover, setHumanTakeover] = useState(false);
  const [sessionId, setSessionId] = useState<string>('');

  // 1. Initialize sessionId
  useEffect(() => {
    let sid = localStorage.getItem('app_chat_sid');
    if (!sid) {
      sid = `client_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      localStorage.setItem('app_chat_sid', sid);
    }
    setSessionId(sid);
  }, []);

  // 2. Fetch thread from API
  const syncThread = useCallback(async (sid: string) => {
    if (!sid) return;
    try {
      const res = await fetch(`${apiUrl}?sessionId=${encodeURIComponent(sid)}`, {
        cache: 'no-store'
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.messages)) {
        setMessages(data.messages);
        setHumanTakeover(Boolean(data.humanTakeover));
      }
    } catch (err) {
      console.error('[LiveChat] Sync error:', err);
    }
  }, [apiUrl]);

  // 3. Periodic polling
  useEffect(() => {
    if (!sessionId) return;
    syncThread(sessionId);

    const interval = setInterval(() => {
      if (!document.hidden && !isLoading) {
        syncThread(sessionId);
      }
    }, pollInterval);

    return () => clearInterval(interval);
  }, [sessionId, isLoading, pollInterval, syncThread]);

  // 4. Send Message function
  const sendMessage = async (text: string) => {
    if (!text.trim() || !sessionId || isLoading) return;

    const optimisticMsg: ChatMessage = {
      id: `local_${Date.now()}`,
      role: 'user',
      text: text.trim(),
      sender: visitor.name || 'You',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, optimisticMsg]);
    setIsLoading(true);

    try {
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          message: text.trim(),
          visitor,
          metadata: {
            pageUrl: typeof window !== 'undefined' ? window.location.href : '',
            appId: 'react_author_portal'
          }
        }),
      });

      const data = await res.json();
      if (data.humanTakeover !== undefined) {
        setHumanTakeover(data.humanTakeover);
      }
      await syncThread(sessionId);
    } finally {
      setIsLoading(false);
    }
  };

  return {
    messages,
    sendMessage,
    isLoading,
    humanTakeover,
    sessionId,
    refresh: () => syncThread(sessionId),
  };
}
```

---

### Example 3: Node.js / Express Server-to-Server Proxy

If your separate application handles chat messages through your own backend server before relaying to this API:

```javascript
// server.js (Express / Node.js)
const express = require('express');
const axios = require('axios');
const app = express();
app.use(express.json());

const LIVE_CHAT_API = "https://next-js-eleven-labs-voiceagent-5tj62igi7.vercel.app/api/live-chat";

// Forward visitor message
app.post('/api/proxy/chat/send', async (req, res) => {
  try {
    const { userId, message, userProfile } = req.body;

    const response = await axios.post(LIVE_CHAT_API, {
      sessionId: `user_${userId}`,
      message: message,
      visitor: {
        name: userProfile?.name,
        email: userProfile?.email,
        phone: userProfile?.phone,
      },
      metadata: {
        appId: "backend_relay_service"
      }
    });

    res.json(response.data);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Forward fetch history
app.get('/api/proxy/chat/history', async (req, res) => {
  try {
    const { userId } = req.query;
    const response = await axios.get(`${LIVE_CHAT_API}?sessionId=user_${userId}`);
    res.json(response.data);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.listen(4000, () => console.log('Proxy running on port 4000'));
```

---

### Example 4: cURL Commands for Quick Testing

#### 1. Post a Message:
```bash
curl -X POST "https://next-js-eleven-labs-voiceagent-5tj62igi7.vercel.app/api/live-chat" \
  -H "Content-Type: application/json" \
  -d '{
    "sessionId": "curl_test_session_01",
    "message": "Hi Emma! Do you help with book cover designs?",
    "visitor": {
      "name": "Arthur Pendelton",
      "email": "arthur@example.com",
      "phone": "+1 404-555-0199",
      "bookTopic": "Fiction"
    }
  }'
```

#### 2. Get Thread History:
```bash
curl -X GET "https://next-js-eleven-labs-voiceagent-5tj62igi7.vercel.app/api/live-chat?sessionId=curl_test_session_01"
```

---

## 🛠️ 5. Integration Best Practices & Tips

1. **Session Persistence**: Always store `sessionId` in `localStorage` or `sessionStorage` so that page reloads or navigation do not lose the conversation thread.
2. **Tab Visibility Optimization**: Do not poll when `document.hidden === true`. Only poll when the user is actively viewing your chat interface to minimize unnecessary API requests.
3. **Visual Indicators for Human Takeover**:
   - When `data.humanTakeover === true`, show a banner such as:
     > *"A Senior Publishing Consultant has joined this conversation."*
   - Change avatar/sender indicator when `message.role === "admin"`.
4. **Markdown Rendering**: Emma AI replies often include bold text (e.g. `**Package Name**`) and bullet points (`•`). Use a simple regex or markdown parser to format messages cleanly on your UI.
5. **Auto-Fill Visitor Details**: Whenever a user logs into your external app or enters their email in a form, pass those details in `visitor: { name, email, phone }` with the next message. The API will automatically link the conversation with the corresponding CRM Lead!
