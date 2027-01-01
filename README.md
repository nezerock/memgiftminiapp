# Telegram Mini App

Mini App files are served by `telegram_bot.py` and use the bot's SQLite database.

Set these environment variables on the bot host:

```env
BOT_TOKEN=your_bot_token
WEBAPP_URL=https://your-public-domain.example
WEBAPP_HOST=0.0.0.0
WEBAPP_PORT=8080
```

The domain in `WEBAPP_URL` must be public HTTPS and route to the bot process on `WEBAPP_PORT`. Configure that URL as the bot's Mini App URL in BotFather if needed. The app also sets the chat menu button when the bot starts.

The app supports report submission (one optional image), report history, contest progress, admin review, contest creation, broadcasts, bans, admin assignment, and database backup/restore. Existing bot commands and keyboards remain available.
