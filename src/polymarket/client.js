const axios = require("axios");
const config = require("../config");
const logger = require("../utils/logger");

class PolymarketClient {
  constructor() {
    this.marketId = config.polymarket.marketId;
    this.baseUrl = "https://clob.polymarket.com";
    this.gammaUrl = "https://gamma-api.polymarket.com";
    this.upTokenId = null;
    this.downTokenId = null;

    // Cache pour l'order book
    this.orderBookCache = new Map();
  }

  async getOrderBook(marketId = null, direction = "Up") {
    try {
      // Toujours re-fetcher les token_ids (marché change toutes les 5min)
      const marketInfo = await this.getMarketInfo(marketId || this.marketId);
      const clobTokenIds = JSON.parse(marketInfo.clobTokenIds);
      this.upTokenId = clobTokenIds[0];
      this.downTokenId = clobTokenIds[1];

      const tokenId = direction === "Up" ? this.upTokenId : this.downTokenId;
      console.log(
        `   🔑 token_id (${direction}): ${tokenId.substring(0, 10)}...`,
      );

      console.log(`   🌐 CLOB URL: ${this.baseUrl}/book?token_id=${tokenId}`);

      const response = await axios.get(`${this.baseUrl}/book`, {
        params: { token_id: tokenId },
        timeout: 5000,
      });

      return this.formatOrderBook(response.data);
    } catch (error) {
      console.log(`⚠️ API CLOB: ${error.response?.status} ${error.message}`);
      return this.getOrderBookFallback(marketId);
    }
  }

  async getMarketInfo(marketId) {
    try {
      const response = await axios.get(`${this.gammaUrl}/markets/${marketId}`);
      return response.data;
    } catch (error) {
      return null;
    }
  }

  formatOrderBook(rawData) {
    const bids = (rawData.bids || [])
      .map((bid) => ({
        price: parseFloat(bid.price),
        size: parseFloat(bid.size),
        value: parseFloat(bid.price) * parseFloat(bid.size),
      }))
      .sort((a, b) => b.price - a.price);

    const asks = (rawData.asks || [])
      .map((ask) => ({
        price: parseFloat(ask.price),
        size: parseFloat(ask.size),
        value: parseFloat(ask.price) * parseFloat(ask.size),
      }))
      .sort((a, b) => a.price - b.price);

    return {
      bids,
      asks,
      spread: this.calculateSpread(bids, asks),
      midPrice: this.calculateMidPrice(bids, asks),
      liquidity: {
        bids: bids.reduce((sum, b) => sum + b.value, 0),
        asks: asks.reduce((sum, a) => sum + a.value, 0),
        total:
          bids.reduce((sum, b) => sum + b.value, 0) +
          asks.reduce((sum, a) => sum + a.value, 0),
      },
      timestamp: Date.now(),
    };
  }

  calculateSpread(bids, asks) {
    if (bids.length === 0 || asks.length === 0) return 100;
    const bestBid = bids[0].price;
    const bestAsk = asks[0].price;
    return ((bestAsk - bestBid) / bestBid) * 100;
  }

  calculateMidPrice(bids, asks) {
    if (bids.length === 0 || asks.length === 0) return null;
    return (bids[0].price + asks[0].price) / 2;
  }

  async getOrderBookFallback(marketId = null) {
    try {
      // getMarketPrices fonctionne déjà correctement
      const prices = await this.getMarketPrices(marketId || this.marketId);

      if (!prices || prices.up <= 0 || prices.up >= 1) {
        throw new Error(`Prix invalides: ${JSON.stringify(prices)}`);
      }

      console.log(
        `   📊 Fallback prices - UP: ${(prices.up * 100).toFixed(1)}¢ | DOWN: ${(prices.down * 100).toFixed(1)}¢`,
      );

      return {
        asks: [{ price: (prices.up + 0.01).toFixed(2), size: "100" }],
        bids: [{ price: (prices.up - 0.01).toFixed(2), size: "100" }],
        up: prices.up,
        down: prices.down,
        _source: "FALLBACK_MARKET_PRICES",
      };
    } catch (e) {
      console.log(`❌ Fallback error: ${e.message}`);
      return {
        asks: [{ price: "0.50", size: "0" }],
        bids: [{ price: "0.50", size: "0" }],
        up: 0.5,
        down: 0.5,
        _source: "FALLBACK_DEFAULT",
      };
    }
  }

  async getMarketLiquidity(marketId = null) {
    try {
      const id = marketId || this.marketId;

      // Utiliser Gamma API directement (fonctionne avec l'ID numérique)
      const response = await axios.get(`${this.gammaUrl}/markets/${id}`);
      const market = response.data;

      return {
        yesLiquidity: market.volume_24hr || 10000,
        noLiquidity: market.volume_24hr || 10000,
        totalLiquidity: (market.volume_24hr || 10000) * 2,
        spread: 1.0, // Gamma ne donne pas le spread directement
        bidLiquidity: market.volume_24hr || 10000,
        askLiquidity: market.volume_24hr || 10000,
        price: market.price,
        volume: market.volume_24hr,
        question: market.question,
        timestamp: Date.now(),
      };
    } catch (error) {
      console.log("⚠️ Gamma inaccessible, fallback...");
      return {
        yesLiquidity: 10000,
        noLiquidity: 10000,
        totalLiquidity: 20000,
        spread: 1.0,
        bidLiquidity: 10000,
        askLiquidity: 10000,
        timestamp: Date.now(),
      };
    }
  }

  // Pour le trading en direct, vous pouvez ajouter cette méthode plus tard
  async placeBet(outcome, amount, price) {
    console.log(
      "⚠️ Trading en direct non implémenté dans cette version simplifiée",
    );
    return { success: false, message: "Trading désactivé" };
  }

  // Dans votre client Polymarket
  // Dans src/polymarket/client.js
  async getCurrentPrice(marketId, side) {
    try {
      // Utiliser l'API Gamma publique (pas besoin d'authentification)
      const response = await axios.get(
        `https://gamma-api.polymarket.com/markets/${marketId}`,
      );

      if (response.data) {
        // Le prix est entre 0 et 1
        const price = parseFloat(response.data.price);

        // Ajuster selon le side (si nécessaire)
        // Pour les marchés binaires, le prix est le même pour les deux côtés
        // mais représente la probabilité de l'outcome "Yes"
        if (side === "SELL") {
          // Pour "Down", le prix est 1 - price
          return 1 - price;
        }
        return price;
      }
      return null;
    } catch (error) {
      console.log("Erreur récupération prix via Gamma:", error.message);

      // Fallback: utiliser l'API CLOB publique
      try {
        const clobResponse = await axios.get(
          `https://clob.polymarket.com/books/${marketId}`,
        );
        if (clobResponse.data) {
          const book = clobResponse.data;
          if (side === "BUY") {
            // Prix pour acheter = meilleur ask
            return parseFloat(book.asks?.[0]?.price || 0.5);
          } else {
            // Prix pour vendre = meilleur bid
            return parseFloat(book.bids?.[0]?.price || 0.5);
          }
        }
      } catch (clobError) {
        console.log("Fallback CLOB échoué:", clobError.message);
      }

      return null;
    }
  }

  async getMarketPrices(marketId = null) {
    try {
      const market = await this.getActiveMarket();
      if (!market) throw new Error("Pas de marché actif");

      const outcomePrices = JSON.parse(market.outcomePrices);
      const clobTokenIds = JSON.parse(market.clobTokenIds);

      this.upTokenId = clobTokenIds[0];
      this.downTokenId = clobTokenIds[1];
      this.activeMarketId = market.id;

      return {
        up: parseFloat(outcomePrices[0]), // ex: 0.505
        down: parseFloat(outcomePrices[1]), // ex: 0.495
        bestBid: market.bestBid, // 0.50 ← prix CLOB direct
        bestAsk: market.bestAsk, // 0.51
        upTokenId: clobTokenIds[0],
        downTokenId: clobTokenIds[1],
        marketId: market.id,
        endDate: market.endDate,
        timestamp: Date.now(),
      };
    } catch (error) {
      console.log("Erreur récupération prix:", error.message);
      return null;
    }
  }

  async getActiveMarket() {
    try {
      const now = Math.floor(Date.now() / 1000);
      const windowStart = Math.floor(now / 300) * 300;
      const slug = `btc-updown-5m-${windowStart}`;

      console.log(`   🔍 Slug: ${slug}`);

      const response = await axios.get(
        `https://gamma-api.polymarket.com/events/slug/${slug}`,
        { timeout: 5000 },
      );

      const market = response.data.markets?.[0];
      if (!market) throw new Error("Pas de market dans l'event");

      return market;
    } catch (e) {
      // Fenêtre suivante pas encore créée → essayer fenêtre précédente
      try {
        const now = Math.floor(Date.now() / 1000);
        const prevSlug = `btc-updown-5m-${Math.floor(now / 300) * 300 - 300}`;
        console.log(`   🔍 Retry slug précédent: ${prevSlug}`);
        const response = await axios.get(
          `https://gamma-api.polymarket.com/events/slug/${prevSlug}`,
          { timeout: 5000 },
        );
        return response.data.markets?.[0] || null;
      } catch {
        console.log("❌ getActiveMarket error:", e.message);
        return null;
      }
    }
  }

  // Version simplifiée pour getCurrentPrice
  async getCurrentPrice(marketId, side) {
    const prices = await this.getMarketPrices(marketId);
    if (!prices) return null;

    if (side === "BUY") {
      // Pour acheter, on paie le bestAsk
      return prices.ask;
    } else {
      // Pour vendre, on reçoit le bestBid
      return 1 - prices.bid; // Prix du "Down"
    }
  }

  // Pour obtenir les token IDs (nécessaire pour le trading réel)
  async getTokenIds(marketId) {
    try {
      const response = await axios.get(
        `https://gamma-api.polymarket.com/markets/${marketId}`,
      );
      const market = response.data;

      if (market.clobTokenIds && market.clobTokenIds.length >= 2) {
        return {
          up: market.clobTokenIds[0],
          down: market.clobTokenIds[1],
        };
      }
      return null;
    } catch (error) {
      console.log("Erreur récupération token IDs:", error.message);
      return null;
    }
  }

  async getMidpointPrice(tokenId) {
    try {
      const midpoint = await this.clobClient.getMidpoint(tokenId);
      return parseFloat(midpoint);
    } catch (error) {
      console.error("Erreur récupération midpoint:", error);
      return null;
    }
  }
}

module.exports = PolymarketClient;
