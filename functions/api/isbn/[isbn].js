export async function onRequestGet({ params }) {
  const isbn = String(params.isbn || "").replace(/[^0-9Xx]/g, "");
  if (!isbn) {
    return new Response(JSON.stringify({ error: "Invalid ISBN" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const upstream = `https://api.bookscouter.com/v4/search/new?term=${encodeURIComponent(isbn)}&itemsPerPage=10&page=1`;
  const res = await fetch(upstream, {
    headers: { Accept: "application/json", "User-Agent": "BookKeeperApp/1.0" },
  });

  const body = await res.text();
  return new Response(body, {
    status: res.status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "public, max-age=86400",
    },
  });
}