# Optional Telegram reminder backend (not deployed)
The static Mini App cannot deliver background Telegram messages. This independent Cloudflare Workers service implements an opt-in private-chat reminder bot. It does not change the existing bot until you configure it.

1. Create a Worker (using this ES module as its entrypoint) and a KV namespace, bind it under the name RC_SUBSCRIPTIONS.
2. Configure encrypted Worker secrets BOT_TOKEN (the token from BotFather) and WEBHOOK_SECRET (random 32+ character secret composed of letters, numbers, _ or -). Never commit them or paste them in chat.
3. Configure a scheduled trigger `*/5 * * * *` (UTC). Scheduling and third-party network delays can make reminders late; they are best effort.
4. Register the `https://YOUR-WORKER.workers.dev/telegram` URL as the Telegram Bot API webhook with the same secret_token, then verify getWebhookInfo. Setting a webhook replaces the bot's previous webhook; do not change an existing production bot without checking its current backend.
5. In private chat, /start explains the service; /subscribe opts in, /stop opts out and deletes the subscription key. /status checks state. A sent marker expires within one day. No broadcast by default. No payment integrations.

Requires a Cloudflare account, a bot token and permission to configure its webhook. Test with a separate test bot before switching your existing bot. There is no live backend or subscription button in this static release.
