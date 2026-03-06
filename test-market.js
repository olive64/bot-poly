// test-market.js
const axios = require("axios");

async function test() {
  const now = Math.floor(Date.now() / 1000);
  const windowStart = Math.floor(now / 300) * 300;
  const slug = `btc-updown-5m-${windowStart}`;

  console.log("now:", now);
  console.log("windowStart:", windowStart);
  console.log("slug:", slug);
  console.log("URL:", `https://gamma-api.polymarket.com/events/slug/${slug}`);

  const response = await axios.get(
    `https://gamma-api.polymarket.com/events/slug/${slug}`,
  );
  console.log("market id:", response.data.markets?.[0]?.id);
  console.log("outcomePrices:", response.data.markets?.[0]?.outcomePrices);
  console.log("bestAsk:", response.data.markets?.[0]?.bestAsk);
}

test().catch(console.error);
