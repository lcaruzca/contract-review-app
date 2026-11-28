# Contract Review

A simple web app for reviewing a contract. Upload a PDF, read it on the left, and ask questions about it in a chat on the right. Answers come back with citations from the contract and a short explanation of the reasoning.

## Key features

- **PDF upload and preview:** drag and drop a PDF, or browse for one. It shows in a built-in viewer that scrolls independently of the chat.
- **Replace the contract at any time:** use "Replace file" or drop a new PDF on the contract panel.
- **Chat about the contract:** ask plain-language questions and get an answer, the **citations** it is based on, and the **reasoning** behind it.
- **Clear feedback:** a typing indicator while waiting, and friendly messages for non-PDF files, timeouts and connection problems.
- **No install or build step:** plain HTML, CSS and JavaScript.

## Run it locally

You need a web browser, an internet connection, and (for the easiest option) Python 3, which comes with macOS.

1. Download or clone this repository and open a terminal in its folder:

   ```bash
   git clone https://github.com/lcaruzca/contract-review-app.git
   cd contract-review-app
   ```

2. Start a small local web server:

   ```bash
   python3 -m http.server 8000
   ```

3. Open <http://localhost:8000> in your browser.
4. Drop in a PDF contract and ask a question.

To stop the server, press `Ctrl+C` in the terminal.

> Opening `index.html` by double-clicking it may work, but some browsers block the chat requests from `file://` pages. Using the local server above avoids that.

## How it works

- `index.html`: the page layout (contract panel and chat panel).
- `styles.css`: the styling.
- `app.js`: handles file upload, the PDF preview and the chat.

When you send a question, the app posts the PDF and your question to an [n8n](https://n8n.io) webhook, which returns a JSON answer shaped like `{ "response": "...", "citation": ["..."], "reasoning": "..." }`. The webhook address is set at the top of `app.js` (`WEBHOOK_URL`). To use your own n8n workflow, replace that value.

## Privacy note

The contract you upload is sent to the webhook configured in `app.js` so it can be analysed. Only upload documents you are comfortable sharing with that service.
