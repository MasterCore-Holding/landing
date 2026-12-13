const rsa = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
const pair = await crypto.subtle.generateKey({
  ...rsa, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]),
}, true, ["sign", "verify"]);
const jwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
const env = {
  ACCESS_TEAM_DOMAIN: "team.example",
  ACCESS_AUD: "test-aud",
  ALLOWED_EMAIL: "test@example.org",
  JARVIS_ACTION_WEBHOOK_URL: "https://hook.example/action",
  JARVIS_ACTION_WEBHOOK_SECRET: "test-only",
};

function encode(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

async function sign(claims = {}, header = {}) {
  const now = Math.floor(Date.now() / 1000);
  const payload = encode({
    iss: "https://team.example", aud: [env.ACCESS_AUD], email: env.ALLOWED_EMAIL,
    exp: now + 300, nbf: now - 60, ...claims,
  });
  const input = encode({ alg: "RS256", kid: "test", ...header }) + "." + payload;
  const signature = await crypto.subtle.sign(rsa, pair.privateKey, Buffer.from(input));
  return input + "." + Buffer.from(signature).toString("base64url");
}

export { env, jwk, sign };
