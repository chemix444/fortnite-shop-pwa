self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let payload = {
    title: "Fortnite Shop Watch",
    body: "New shop alert available.",
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-72.png",
    image: undefined,
    tag: "fn-shop-alert",
    data: { url: "/" },
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = {
        title: parsed.title || payload.title,
        body: parsed.body || payload.body,
        icon: parsed.icon || payload.icon,
        badge: parsed.badge || payload.badge,
        image: parsed.image || undefined,
        tag: parsed.tag || payload.tag,
        data: {
          ...payload.data,
          ...(parsed.data && typeof parsed.data === "object" ? parsed.data : {}),
        },
      };
    } catch {
      const text = event.data.text();
      if (text) {
        payload.body = text;
      }
    }
  }

  const options = {
    body: payload.body,
    icon: payload.icon,
    badge: payload.badge,
    tag: payload.tag,
    data: payload.data,
    ...(payload.image ? { image: payload.image } : {}),
  };

  event.waitUntil(self.registration.showNotification(payload.title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const rawUrl =
    event.notification.data && typeof event.notification.data.url === "string"
      ? event.notification.data.url
      : "/";

  let targetUrl = new URL("/", self.location.origin).href;
  try {
    const resolved = new URL(rawUrl, self.location.origin);
    if (resolved.origin === self.location.origin) {
      targetUrl = resolved.href;
    }
  } catch {
    targetUrl = new URL("/", self.location.origin).href;
  }

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(async (clientList) => {
        for (const client of clientList) {
          if (client.url.startsWith(self.location.origin)) {
            if ("focus" in client) {
              await client.focus();
            }
            if ("navigate" in client && client.url !== targetUrl) {
              try {
                await client.navigate(targetUrl);
              } catch {
                client.postMessage({
                  type: "NOTIFICATION_NAVIGATE",
                  url: targetUrl,
                  data: event.notification.data || {},
                });
              }
            } else {
              client.postMessage({
                type: "NOTIFICATION_NAVIGATE",
                url: targetUrl,
                data: event.notification.data || {},
              });
            }
            return;
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
      })
  );
});
