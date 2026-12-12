/**
 * Words for findings shown in the stop panel: a readable name and a preview
 * that hides most of the value. Display only; nothing here is stored.
 */
(function (root) {
  const PT = root.PromptTracer || (root.PromptTracer = {});

  const NAMES = {
    ANTHROPIC_KEY: 'Anthropic key', OPENAI_KEY: 'OpenAI key', OPENROUTER_KEY: 'OpenRouter key',
    XAI_KEY: 'xAI key', GROQ_KEY: 'Groq key', PERPLEXITY_KEY: 'Perplexity key',
    HUGGINGFACE_TOKEN: 'Hugging Face token', REPLICATE_TOKEN: 'Replicate token',
    DEEPSEEK_KEY: 'DeepSeek key', MISTRAL_KEY: 'Mistral key', GITHUB_TOKEN: 'GitHub token',
    GITLAB_TOKEN: 'GitLab token', NPM_TOKEN: 'npm token', PYPI_TOKEN: 'PyPI token',
    ATLASSIAN_TOKEN: 'Atlassian token', LINEAR_KEY: 'Linear key', NOTION_TOKEN: 'Notion token',
    POSTMAN_KEY: 'Postman key', FIGMA_TOKEN: 'Figma token', SENTRY_TOKEN: 'Sentry token',
    AWS_ACCESS_KEY: 'AWS access key', GOOGLE_API_KEY: 'Google API key',
    DIGITALOCEAN_TOKEN: 'DigitalOcean token', DOPPLER_TOKEN: 'Doppler token',
    DATABRICKS_TOKEN: 'Databricks token', SUPABASE_KEY: 'Supabase key', VAULT_TOKEN: 'Vault token',
    HEROKU_KEY: 'Heroku key', VERCEL_TOKEN: 'Vercel token', STRIPE_KEY: 'Stripe live key',
    SENDGRID_KEY: 'SendGrid key', SHOPIFY_TOKEN: 'Shopify token', SLACK_TOKEN: 'Slack token',
    SLACK_WEBHOOK: 'Slack webhook', PRIVATE_KEY: 'Private key', JWT: 'Login token (JWT)',
    PASSWORD: 'Password', API_KEY: 'API key', CARD_NUMBER: 'Card number', IBAN: 'Bank account (IBAN)',
    SSN: 'Social Security number',
  };

  function name(label) {
    return NAMES[label] || label.toLowerCase().replace(/_/g, ' ');
  }

  // Enough to recognise which value it is, not enough to use it.
  function preview(finding) {
    const v = finding.value;
    switch (finding.kind) {
      case 'card':
        return `•••• ${v.replace(/\D/g, '').slice(-4)}`;
      case 'ssn':
        return `•••-••-${v.replace(/\D/g, '').slice(-4)}`;
      case 'iban':
        return `${v.slice(0, 2)}•• •••• ${v.replace(/ /g, '').slice(-4)}`;
      default:
        if (finding.label === 'PRIVATE_KEY') return '-----BEGIN … PRIVATE KEY-----';
        if (finding.label === 'PASSWORD') return `${v.slice(0, 1)}${'•'.repeat(Math.min(8, Math.max(3, v.length - 1)))}`;
        return v.length > 16 ? `${v.slice(0, Math.min(8, Math.floor(v.length / 4)))}…${v.slice(-4)}` : '••••••••';
    }
  }

  function lineOf(text, offset) {
    let line = 1;
    for (let i = 0; i < offset; i++) if (text.charCodeAt(i) === 10) line++;
    return line;
  }

  const describe = { name, preview, lineOf };
  PT.describe = describe;
  if (typeof module === 'object' && module.exports) module.exports = describe;
})(globalThis);
