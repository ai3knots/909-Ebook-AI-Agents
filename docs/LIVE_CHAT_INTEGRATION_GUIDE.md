# ⚡ Live Chat API - Quick Integration Guide

Connect your external app to **Emma AI** and **MPH CRM** in 2 simple API calls.

---

## 1. Endpoints

- **Live Staging URL**: `https://next-js-eleven-labs-voiceagent-5tj62igi7.vercel.app/api/live-chat`
- **Local Dev URL**: `http://localhost:3000/api/live-chat`

---

## 2. Step 1: Send Message (Inbound)

**`POST /api/live-chat`**

Send visitor messages to Emma & CRM.

### Request
```json
{
  "sessionId": "visitor_12345",
  "message": "Hi, I have a 50-page manuscript ready to publish. What packages do you have?",
  "visitor": {
    "name": "Arthur Pendelton",
    "email": "arthur@example.com",
    "phone": "+1 404-555-0199",
    "bookTopic": "Historical Fiction",
    "writingStage": "Completed Manuscript"
  },
  "metadata": {
    "appId": "author_portal",
    "pageUrl": "https://yourapp.com/pricing"
  }
}
```

### Response
```json
{
  "success": true,
  "reply": "Hello Arthur! Wonderful to meet you. What is your main goal for publishing?",
  "humanTakeover": false,
  "chatLogId": "6ad0e1b29f316e890b00ab27"
}
```
*Note: If `humanTakeover: true`, a human admin in the CRM has paused Emma to talk to the visitor directly.*

---

## 3. Step 2: Receive Admin Replies (Polling)

**`GET /api/live-chat?sessionId=visitor_12345`**

Call this every 2–3 seconds to fetch new replies from Emma or the Human Admin.

### Response
```json
{
  "humanTakeover": false,
  "messages": [
    {
      "role": "user",
      "sender": "Arthur Pendelton",
      "text": "Hi, I have a manuscript..."
    },
    {
      "role": "agent",
      "sender": "Emma (MPH Advisor)",
      "text": "Hello Arthur! What is your main goal?"
    },
    {
      "role": "admin",
      "sender": "Senior Publishing Consultant",
      "text": "Hello Arthur, I am stepping in to help with your contract."
    }
  ]
}
```

---

## 4. Minimal JavaScript Code (Copy & Paste)

```javascript
const API_URL = "https://next-js-eleven-labs-voiceagent-5tj62igi7.vercel.app/api/live-chat";
const sessionId = localStorage.getItem("chat_session") || "v_" + Date.now();
localStorage.setItem("chat_session", sessionId);

// 1. Send Message
async function sendMessage(text) {
  const res = await fetch(API_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sessionId: sessionId,
      message: text,
      visitor: {
        name: "Arthur Pendelton",
        email: "arthur@example.com",
        phone: "+1 404-555-0199"
      },
      metadata: {
        pageUrl: window.location.href
      }
    })
  });
  return res.json();
}

// 2. Poll for New Messages
async function checkUpdates() {
  const res = await fetch(`${API_URL}?sessionId=${encodeURIComponent(sessionId)}`);
  const data = await res.json();
  if (data.messages) {
    console.log("Conversation thread:", data.messages);
    console.log("Is Human Admin in control?", data.humanTakeover);
  }
}

// Poll every 3 seconds
setInterval(checkUpdates, 3000);
```

---

## 5. Summary of Fields

| Field | Purpose |
| :--- | :--- |
| `sessionId` | Unique visitor ID (keep same across user's session). |
| `message` | The visitor's message text. |
| `visitor` | Name, email, phone (CRM will automatically create/link a Lead!). |
| `metadata` | `pageUrl` and `appId` so the CRM shows what page the author is looking at. |
| `role` | `'user'` = Visitor, `'agent'` = Emma AI, `'admin'` = Senior Consultant. |
