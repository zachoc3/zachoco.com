// Handles POST /api/contact. Everything else is a static file from public/.
// Setup (bindings, secrets) is described in README.md beside this file. If any of it is missing, the form refuses
// messages rather than running without its checks.

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const FROM = { name: "zachoco.com contact form", email: "form@zachoco.com" };
const MAX_BODY_BYTES = 32 * 1024;

// Keep in step with the maxlength values in public/index.html.
const FIELDS = {
	name: { label: "Name", max: 100, required: true },
	email: { label: "Email", max: 200, required: true },
	message: { label: "Message", max: 5000, required: true, multiline: true },
};

export default {
	async fetch(request, env) {
		if (new URL(request.url).pathname === "/api/contact") return contact(request, env);
		return env.ASSETS.fetch(request);
	},
};

async function contact(request, env) {
	if (request.method !== "POST") return reply(405, { Allow: "POST" });

	const url = new URL(request.url);
	if (request.headers.get("Origin") !== url.origin) return reply(403);

	if (!env.EMAIL || !env.CONTACT_LIMIT || !env.TURNSTILE_SECRET || !env.CONTACT_TO) {
		console.error("Contact form is not configured");
		return reply(503);
	}

	const ip = request.headers.get("CF-Connecting-IP") || "unknown";
	const { success: underLimit } = await env.CONTACT_LIMIT.limit({ key: ip });
	if (!underLimit) return reply(429);

	const form = await readForm(request);
	if (!form) return reply(400);

	// Hidden checkbox that people never see. Answer as if it worked so a bot learns nothing.
	if (form.has("botcheck")) return reply(200);

	const values = readFields(form);
	if (!values) return reply(400);

	if (!(await isHuman(form.get("cf-turnstile-response"), ip, url.hostname, env))) return reply(403);

	try {
		// Only ever goes to CONTACT_TO. Nothing is sent to the address the visitor typed, so the form
		// can't be used to flood someone else's inbox.
		await env.EMAIL.send({
			to: env.CONTACT_TO,
			from: FROM,
			replyTo: values.email,
			subject: "Message from zachoco.com",
			text: Object.entries(FIELDS)
				.filter(([key]) => values[key])
				.map(([key, { label, multiline }]) => `${label}:${multiline ? "\n" : " "}${values[key]}`)
				.join("\n"),
		});
	} catch (err) {
		console.error("Contact email failed", err.code || err.message);
		return reply(502);
	}
	return reply(200);
}

async function readForm(request) {
	// Count the bytes as they arrive, because Content-Length can be missing.
	const chunks = [];
	let size = 0;
	try {
		for await (const chunk of request.body ?? []) {
			size += chunk.byteLength;
			if (size > MAX_BODY_BYTES) return null;
			chunks.push(chunk);
		}
		return await new Response(new Blob(chunks), {
			headers: { "Content-Type": request.headers.get("Content-Type") || "" },
		}).formData();
	} catch {
		return null;
	}
}

function readFields(form) {
	const values = {};
	for (const [key, { max, required, multiline }] of Object.entries(FIELDS)) {
		const raw = form.get(key) ?? "";
		if (typeof raw !== "string") return null;
		// Browsers count a line break as one character but send two.
		const value = raw.replace(/\r\n?/g, "\n").trim();
		if (value.length > max || (required && !value)) return null;
		if (!multiline && /[\u0000-\u001f\u007f]/.test(value)) return null;
		values[key] = value;
	}
	return /^[^\s@<>,;"]+@[^\s@<>,;"]+$/.test(values.email) ? values : null;
}

async function isHuman(token, ip, hostname, env) {
	if (typeof token !== "string" || !token || token.length > 2048) return false;
	try {
		const response = await fetch(VERIFY_URL, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ secret: env.TURNSTILE_SECRET, response: token, remoteip: ip }),
		});
		const result = await response.json();
		return result.success === true && result.hostname === hostname && result.action === "contact";
	} catch (err) {
		console.error("Turnstile check failed", err.message);
		return false;
	}
}

function reply(status, headers = {}) {
	return Response.json(
		{ success: status === 200 },
		{ status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers } },
	);
}
