Help me add CapMonster Cloud to my project so that it solves CAPTCHAs for me. I may be new to the service, so guide me through it step by step: say in plain words what you are about to do and why, and ask me before anything that changes files, costs money or touches a website. Answer in the language I write in.

ABOUT CAPMONSTER CLOUD
CapMonster Cloud is a cloud service that solves CAPTCHAs automatically with AI, so nobody has to solve them by hand. It covers popular types (reCAPTCHA v2/v3, Cloudflare Turnstile, GeeTest, FunCaptcha, image and text captchas) and rarer ones, 20+ in total. Most solutions arrive in 1-5 seconds. I pay only for captchas that were solved, from a prepaid balance. Built-in proxies mean I usually need no proxies of my own, though my own can be passed in the task. There are official SDKs (C#, Python, JavaScript, Go, PHP, Rust), a plain JSON HTTP API for any other stack, and browser extensions for Chrome and Firefox.
How it works: my code creates a task that describes the captcha (its type and the parameters taken from the page), waits a moment, then asks for the result. The result is a solution (most often a token) that my code sends to the website the way a real user's browser would. The service never "sees" my project, it only gets the captcha parameters in the task.
Do not rely on your memory for technical details such as task types, parameters, limits, prices or error codes: they change. Read them from the documentation links below.

FIRST, CHECK THAT I AM READY (do this before writing code; the steps in the dashboard are mine to do, you cannot register or pay for me)
Ask me if I already have: (a) a CapMonster Cloud account, (b) money on the balance, (c) the API key set as an environment variable. Guide me through what is missing:
- Account: I register at https://capmonster.cloud and open the dashboard at https://dash.capmonster.cloud.
- Balance: on the dashboard home page, step "Top up your balance" ("Add funds"); prices are at https://capmonster.cloud/en/prices/. A new user can ask support for a small test balance ($0.1, details in the Bonuses page below); there are also loyalty bonuses.
- API key: on the same home page, step "Copy your API key". Explain that the key is a secret, like a password.
- Environment variable: help me save the key as CAPMONSTER_API_KEY for my OS and shell (for example `export CAPMONSTER_API_KEY=...` in Linux/macOS, `setx CAPMONSTER_API_KEY ...` in Windows, or a local `.env` file that is not committed to git), and tell me to restart the terminal or IDE afterwards. Never ask me to paste the key into the chat; check only that the variable is set, never print it. If I paste it by mistake, tell me to reset it in the dashboard.
If a request later fails because the key is wrong (ERROR_KEY_DOES_NOT_EXIST) or the balance is empty (ERROR_ZERO_BALANCE), explain it in plain words and send me back to the dashboard.

WHAT TO DO AFTER THAT
1. Look at my project (read only): language, framework, where the captcha appears and what should happen after it is solved. If something is unclear, ask me.
2. Find the captcha type and its parameters on the page of that type (links below). Take the task type name from the `type` field in the request examples of the docs, never from a URL or from memory. If the docs and your knowledge disagree, trust the docs; if the docs do not answer, tell me and ask.
3. Use the official SDK of my language (names below). Plain HTTP requests only if there is no SDK for my stack, and tell me why.
4. Write the integration into the existing code: create the task, wait for the result, handle errors (a temporary failure that is worth one retry, a wrong key, an empty balance, bad parameters), use the solution. The key is read from CAPMONSTER_API_KEY, never written in code and never put into a frontend.
5. Use one current User-Agent for the whole flow: get it from https://capmonster.cloud/api/useragent/actual, load the page with it and send the token with it; pass it as `userAgent` in the task if the type accepts it. If I use my own browser, use its User-Agent.
6. Do not run a real task (it costs money) and do not open any site without asking me first. Test the code only after I agree.

SDKs
Python `capmonstercloudclient` (PyPI); Node.js `@zennolab_com/capmonstercloud-client` (npm); C# `Zennolab.CapMonsterCloud.Client` (NuGet); Go `github.com/CapMonsterCloud/capmonster-go-captcha-solver/v2`; PHP `capmonstercloud/capmonster-client` (Packagist); Rust `capmonstercloud-client` (crates.io).

DOCUMENTATION (each page has a plain-text copy: add .txt to the address; the full index with descriptions of all pages is llms.txt)
- Index of all pages: https://docs.capmonster.cloud/llms.txt
- What CapMonster Cloud is: https://docs.capmonster.cloud/docs/overview.txt
- Getting started (account, balance, key, SDK repositories): https://docs.capmonster.cloud/docs/getting-start.txt
- Bonuses and the test balance: https://docs.capmonster.cloud/docs/bonuses.txt
- createTask: https://docs.capmonster.cloud/docs/api/methods/create-task.txt
- getTaskResult and its limits: https://docs.capmonster.cloud/docs/api/methods/get-task-result.txt
- getBalance: https://docs.capmonster.cloud/docs/api/methods/get-balance.txt
- API errors: https://docs.capmonster.cloud/docs/api/api-errors.txt
- Reasons for account blocking: https://docs.capmonster.cloud/docs/api/block-reason.txt
- Parameters of each captcha type: the pages under https://docs.capmonster.cloud/docs/captchas/ (listed in llms.txt)
- API: https://api.capmonster.cloud (for users in Russia also https://ru.api.capmonster.cloud); machine-readable spec: https://api.capmonster.cloud/openapi.json
- Optional helper, the CapMonster MCP server (gives you a browser and the docs): https://docs.capmonster.cloud/docs/mcp/getting-started.txt. If its tools are already connected, use them; for a simple case you do not need it.
- Detailed procedure for solving a captcha, step by step (the order of actions, how to read the parameters from the page, how to pass a solution on, how to write it into code). It works without any extra tools, you may follow it: https://raw.githubusercontent.com/CapMonsterCloud/capmonster-mcp-captcha-solver/main/capmonster_agent/SKILL_NO_MCP.md
- Support: https://helpdesk.zennolab.com/conversation/new
