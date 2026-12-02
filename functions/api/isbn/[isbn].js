export async function onRequestGet({ params }) {
  const isbn = String(params?.isbn || "")
    .replace(/[^0-9Xx]/g, "")
    .toUpperCase();

  if (!/^(97[89])?\d{9}[\dX]$/.test(isbn)) {
    return new Response(JSON.stringify({ error: "Invalid ISBN" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const upstream = `https://api.bookscouter.com/v4/search/new?term=${encodeURIComponent(isbn)}&itemsPerPage=10&page=1`;

  try {
    const res = await fetch(upstream, {
      headers: {
        Accept: "application/ld+json, application/json",
        "User-Agent": "Mozilla/5.0 (compatible; BookKeeper/1.0)",
      },
    });

    const body = await res.text();
    const headers = {
      "Content-Type": res.headers.get("Content-Type") || "application/json",
    };

    if (res.ok) {
      headers["Cache-Control"] = "public, max-age=86400";
    } else {
      headers["Cache-Control"] = "no-store";
    }

    return new Response(body, {
      status: res.status,
      headers,
    });
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: "Unable to reach upstream book lookup service",
        detail: err?.message || "Unknown upstream error",
      }),
      {
        status: 502,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        },
      }
    );
  }
}
