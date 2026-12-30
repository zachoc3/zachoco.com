"use strict";

// Submits the contact form in the background so visitors stay on the page.
// Cloudflare Turnstile adds the hidden cf-turnstile-response field; src/worker.mjs checks it.
(function () {
	const form = document.getElementById("contact-form");
	const submit = document.getElementById("contact-submit");
	const success = document.getElementById("contact-success");
	const error = document.getElementById("contact-error");
	if (!form || !submit) return;

	// The standard check box is 300px wide, too wide for small phones. This runs before Turnstile loads.
	const check = form.querySelector(".cf-turnstile");
	if (check && form.clientWidth < 300) check.dataset.size = "compact";

	const defaultError = error.textContent;

	function show(type, message) {
		success.hidden = type !== "success";
		error.hidden = type !== "error";
		error.textContent = message || defaultError;
	}

	form.addEventListener("submit", async function (event) {
		event.preventDefault();
		show(null);

		const data = new FormData(form);
		if (!data.get("cf-turnstile-response")) {
			show("error", "The spam check hasn't finished. Wait a moment and try again.");
			return;
		}

		submit.disabled = true;
		submit.textContent = "Sending…";
		try {
			const response = await fetch(form.action, { method: "POST", body: data });
			if (response.status === 429) {
				show("error", "Too many tries. Please wait a minute and try again.");
				return;
			}
			const result = await response.json();
			if (!result.success) throw new Error("Not sent");
			form.reset();
			show("success");
		} catch {
			show("error");
		} finally {
			// Each check works once, so get a new one for the next try.
			if (window.turnstile) window.turnstile.reset();
			submit.disabled = false;
			submit.textContent = "Send message";
		}
	});
})();
