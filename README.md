# Contract Review App

A simple web app for reviewing a contract. Upload a PDF, read it on the left, and ask questions about it in the chat on the right. Built with plain HTML, CSS and JavaScript: no frameworks, no build tools.

## Key features

- **PDF upload:** click to browse or drag and drop a PDF onto the contract panel.
- **Contract preview:** the PDF is shown next to the chat, so you can read it while you ask questions.
- **Two independent panels:** the contract and the chat scroll separately.
- **Chat with the contract:** your question and the uploaded PDF are sent to a webhook, and the answer appears in the chat.
- **Citations and reasoning:** each answer can show the supporting contract text and a short explanation.
- **Clean, responsive layout:** a navy and orange design that stacks on narrow screens.

## Run it locally

1. Download or clone this repository.
2. Open `index.html` in your web browser (double-click it).

That's it. There is nothing to install.

## Connecting the chat

The app uses two webhooks, set in `config.js` (copy `config.example.js`):

```js
INGEST_URL: '...',
CHAT_URL: '...',
```

- **Ingestion:** when a PDF is uploaded, it is sent once as form data (field `data`) to `INGEST_URL`. The chat stays disabled until this succeeds.
- **Chat:** each question is sent as form data (field `message`) to `CHAT_URL`. The PDF is not re-sent. The backend is assumed to hold one contract at a time.

The chat webhook should reply with JSON in this shape:

```json
{
  "response": "The answer to the question",
  "citation": ["Exact contract text that supports the answer"],
  "reasoning": "One or two sentences on how the citations support the answer"
}
```

A plain-text reply also works and is shown as the answer.

Notes:

- The webhook must allow requests from the browser (CORS).
- The contract you upload is sent to the webhook, so only use a service you trust.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page structure |
| `styles.css` | Styling |
| `app.js` | Upload, PDF preview and chat logic |

## Supabase (feedback and chat history)

Feedback and saved chats go to Supabase through its REST API using only the public anon/publishable key.

1. In the Supabase SQL editor, run `supabase/schema.sql` (creates `feedback` and `chat_messages` with RLS).
2. Copy `config.example.js` to `config.js` and fill in the project URL and anon key. `config.js` is git-ignored. Never put a service-role key in frontend code.
3. Chat messages are saved silently after each answer. **Chat history** in the top bar lists past conversations per contract; re-opening a contract with the same file name shows its earlier Q&A.
