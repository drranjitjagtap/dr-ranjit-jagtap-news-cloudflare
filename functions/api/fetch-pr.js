
function clean(value = "") {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/<[^>]*>/g, "")
    .trim();
}

function getMeta(html, key) {
  const tags = html.match(/<meta\b[^>]*>/gi) || [];

  for (const tag of tags) {
    const attrs = {};
    const regex = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
    let match;

    while ((match = regex.exec(tag))) {
      attrs[match[1].toLowerCase()] =
        match[2] ?? match[3] ?? match[4] ?? "";
    }

    if (
      (attrs.property || "").toLowerCase() === key.toLowerCase() ||
      (attrs.name || "").toLowerCase() === key.toLowerCase()
    ) {
      return attrs.content || "";
    }
  }

  return "";
}

export async function onRequestGet({ request }) {
  const requestUrl = new URL(request.url);
  const target = requestUrl.searchParams.get("url");

  if (!target) {
    return Response.json({ error: "PR URL is required" }, { status: 400 });
  }

  let parsed;

  try {
    parsed = new URL(target);
    if (!["http:", "https:"].includes(parsed.protocol)) {
      throw new Error("Invalid protocol");
    }

    const host = parsed.hostname.toLowerCase();

    if (
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      host.startsWith("169.254.") ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      throw new Error("Private URLs are not allowed");
    }
  } catch {
    return Response.json({ error: "Invalid public URL" }, { status: 400 });
  }

  try {
    const response = await fetch(parsed.href, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; PRMetadataBot/1.0)",
        "Accept": "text/html"
      },
      redirect: "follow",
      signal: AbortSignal.timeout(12000)
    });

    if (!response.ok) {
      throw new Error("Source website could not be accessed");
    }

    const html = (await response.text()).slice(0, 2000000);

    const title =
      getMeta(html, "og:title") ||
      getMeta(html, "twitter:title") ||
      clean(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "");

    const description =
      getMeta(html, "og:description") ||
      getMeta(html, "description") ||
      getMeta(html, "twitter:description") ||
      "";

    let image =
      getMeta(html, "og:image") ||
      getMeta(html, "twitter:image") ||
      "";

    if (image) image = new URL(image, response.url).href;

    let date =
      getMeta(html, "article:published_time") ||
      getMeta(html, "datePublished") ||
      getMeta(html, "pubdate") ||
      getMeta(html, "date");

    if (!date) {
      const jsonDate = html.match(
        /"datePublished"\s*:\s*"([^"]+)"/i
      );
      date = jsonDate?.[1] || "";
    }

    let formattedDate = "Date not available";

    if (date && !isNaN(Date.parse(date))) {
      formattedDate = new Date(date).toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "long",
        year: "numeric",
        timeZone: "UTC"
      });
    }

    if (!title) {
      throw new Error("Article title not found");
    }

    return Response.json({
      title: clean(title),
      description: clean(description),
      image,
      date: formattedDate,
      source: new URL(response.url).hostname
    });

  } catch (error) {
    return Response.json({
      error: error.message || "Unable to fetch PR details"
    }, { status: 500 });
  }
}

