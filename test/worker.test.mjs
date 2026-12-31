// Run with: node --test
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import worker from "../src/worker.mjs";

const ORIGIN = "https://zachoco.com";
let sent, env, verdict, verifyCalls;

beforeEach(() => {
	sent = [];
	verifyCalls = 0;
	verdict = { success: true, hostname: "zachoco.com", action: "contact" };
	globalThis.fetch = async () => (verifyCalls++, Response.json(verdict));
	env = {
		ASSETS: { fetch: async () => new Response("static") },
		EMAIL: { send: async (message) => void sent.push(message) },
		CONTACT_LIMIT: { limit: async () => ({ success: true }) },
		TURNSTILE_SECRET: "secret",
		CONTACT_TO: "owner@example.com",
	};
});

function submit(changes = {}, { origin = ORIGIN, method = "POST" } = {}) {
	const body = new FormData();
	const fields = { name: "Ann", email: "ann@example.org", message: "Hi\r\nthere", "cf-turnstile-response": "token", ...changes };
	for (const [key, value] of Object.entries(fields)) if (value !== null) body.set(key, value);
	return worker.fetch(new Request(`${ORIGIN}/api/contact`, { method, headers: { Origin: origin }, body: method === "POST" ? body : undefined }), env);
}

async function refused(response, status) {
	assert.equal((await response).status, status);
	assert.equal(sent.length, 0);
}

test("sends a real message to the owner only", async () => {
	const response = await submit();
	assert.equal(response.status, 200);
	assert.equal(sent.length, 1);
	assert.equal(sent[0].to, "owner@example.com");
	assert.equal(sent[0].replyTo, "ann@example.org");
	assert.equal(sent[0].text, "Name: Ann\nEmail: ann@example.org\nMessage:\nHi\nthere");
});
test("serves other paths as static files", async () => {
	assert.equal(await (await worker.fetch(new Request(ORIGIN + "/"), env)).text(), "static");
});
test("refuses a missing token without asking Turnstile", async () => {
	await refused(submit({ "cf-turnstile-response": null }), 403);
	assert.equal(verifyCalls, 0);
});
test("refuses a failed, foreign or wrong-action token", async () => {
	for (const bad of [{ success: false }, { hostname: "evil.example" }, { action: "other" }]) {
		verdict = { success: true, hostname: "zachoco.com", action: "contact", ...bad };
		await refused(submit(), 403);
	}
});
test("refuses when Turnstile is unreachable", async () => {
	globalThis.fetch = async () => { throw new Error("down"); };
	await refused(submit(), 403);
});
test("refuses posts from other sites", () => refused(submit({}, { origin: "https://evil.example" }), 403));
test("refuses over the rate limit", async () => {
	env.CONTACT_LIMIT.limit = async () => ({ success: false });
	await refused(submit(), 429);
});
test("quietly drops a ticked honeypot", () => refused(submit({ botcheck: "on" }), 200));
test("refuses bad fields", async () => {
	for (const bad of [{ email: "nope" }, { email: "a@b.c, d@e.f" }, { name: "" }, { name: "a\nBcc: x" }, { message: "x".repeat(5001) }, { message: "x".repeat(40000) }])
		await refused(submit(bad), 400);
});
test("accepts a full-length message with line breaks", async () => {
	assert.equal((await submit({ message: "a\r\n".repeat(2499) + "aa" })).status, 200);
});
test("refuses when not configured", async () => {
	delete env.TURNSTILE_SECRET;
	await refused(submit(), 503);
});
test("reports an email failure", async () => {
	env.EMAIL.send = async () => { throw new Error("no"); };
	await refused(submit(), 502);
});
test("refuses GET", () => refused(submit({}, { method: "GET" }), 405));
