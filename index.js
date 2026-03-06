const { program } = require("commander");
const cron = require("node-cron");
const colors = require("colors");

const BinanceClient = require("./src/exchanges/binance");
const PolymarketClient = require("./src/polymarket/client.js");
const MomentumStrategy = require("./src/strategies/momentum");
const BacktestEngine = require("./src/backtest/engine");
const logger = require("./src/utils/logger");
const config = require("./src/config");
const ExpectedValueCalculator = require("./src/indicators/expectedValue");
const SlippageCalculator = require("./src/utils/slippage");
const PolymarketSlippageCalculator = require("./src/utils/slippage");

class PolymarketTrade {
  constructor(direction, shares, entryPrice, windowStart, windowEnd) {
    this.direction = direction; // 'Up' ou 'Down'
    this.shares = shares; // Nombre de parts achetées
    this.entryPrice = entryPrice; // Prix d'achat (entre 0 et 1)
    this.entryCost = shares * entryPrice; // Coût total en USDC
    this.windowStart = windowStart;
    this.windowEnd = windowEnd;
    this.status = "OPEN";
    this.exitPrice = null;
    this.pnl = null;
    this.exitType = null; // 'TRADED' ou 'RESOLVED'
  }

  // Calcul du PnL si on revend avant résolution
  sellBeforeResolution(exitPrice) {
    this.exitPrice = exitPrice;
    this.pnl = (exitPrice - this.entryPrice) * this.shares;
    this.exitType = "TRADED";
    this.status = "CLOSED";
    return this.pnl;
  }

  // Calcul du PnL à résolution
  resolve(outcome) {
    const isWinner = this.direction === outcome;
    this.exitPrice = isWinner ? 1.0 : 0.0;
    this.pnl = isWinner
      ? (1.0 - this.entryPrice) * this.shares // Gain
      : -this.entryPrice * this.shares; // Perte totale
    this.exitType = "RESOLVED";
    this.status = "CLOSED";
    return this.pnl;
  }
}

class PolymarketBot {
  constructor(mode = "test") {
    this.mode = mode;
    this.binance = new BinanceClient(mode === "test");
    this.polymarket = new PolymarketClient();
    this.strategy = new MomentumStrategy();
    this.isRunning = false;
    this.tradesToday = 0;
    this.dailyResetTime = null;

    // AJOUTEZ CES LIGNES IMPÉRATIVEMENT
    this.openTrades = []; // ← CRITIQUE
    this.completedTrades = []; // ← CRITIQUE

    // Pour le suivi de liquidité en mode TEST
    this.testCapital = 500;
    this.peakCapital = 500;
    this.initialTestCapital = 500;
    this.testTrades = [];

    this.slippageCalculator = new SlippageCalculator(config.trading.slippage);
    this.slippageHistory = [];
    this.evCalculator = new ExpectedValueCalculator();
    this.orderBookMonitor = null;
    this.tradedWindows = new Set();

    // Cache pour le marché actif
    this.cachedMarket = null;
    this.lastMarketSearch = 0;
    this.marketCacheTTL = 5000; // 5 secondes

    this.startPeriodicChecks();
    this.init();
  }

  init() {
    console.log(
      `
╔════════════════════════════════════════╗
║    Polymarket Momentum Bot - BTC 5m    ║
║         Mode: ${this.mode.toUpperCase().cyan}                ║
╚════════════════════════════════════════╝
    `.magenta,
    );

    this.resetDailyCounter();
  }

  // Dans le constructeur, après l'initialisation
  startPeriodicChecks() {
    // Vérification normale toutes les 5 secondes
    setInterval(async () => {
      await this.executeStrategy();
    }, 5000);

    // Vérification plus fréquente autour des fins de fenêtre (toutes les secondes)
    setInterval(async () => {
      const now = new Date();
      const seconds = now.getSeconds();
      const minutes = now.getMinutes();

      // Vérifier si on est dans les 10 secondes avant la fin d'une fenêtre
      // Les fenêtres finissent à : 00, 05, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55
      const isNearWindowEnd = seconds > 50 || seconds < 10;

      if (isNearWindowEnd) {
        // Forcer une vérification rapide des trades à résoudre
        const candles = await this.binance.getCandles("BTC/USDT", "5m", 1);
        const currentPrice = candles[candles.length - 1].close;

        const resolved = this.resolveTrades(Date.now(), currentPrice);
        if (resolved.length > 0) {
          console.log(
            `\n⚡ Résolution rapide en fin de fenêtre: ${resolved.length} trade(s)`,
          );
        }
      }
    }, 1000); // Toutes les 1 seconde
  }

  // Nouvelle méthode pour exécuter un trade en mode TEST avec suivi détaillé
  async executeTestTrade(signal, currentPrice) {
    const tradeSize = this.testCapital * 0.02; // 2% du capital par trade
    const direction = signal.signal;
    const entryPrice = currentPrice;

    // Simuler un slippage réaliste (0.1%)
    const slippage = 0.001;
    const executedEntryPrice =
      direction === "BUY"
        ? entryPrice * (1 + slippage)
        : entryPrice * (1 - slippage);

    // Prix de sortie simulé (on prendra le prochain prix dans la vraie version)
    // Pour l'instant, on utilise le même prix (sera mis à jour au prochain cycle)
    const exitPrice = entryPrice * (direction === "BUY" ? 1.002 : 0.998); // Simulation +/-0.2%

    // Calcul du P&L
    let pnl, pnlPercent;
    if (direction === "BUY") {
      pnl = (exitPrice - executedEntryPrice) * (tradeSize / executedEntryPrice);
      pnlPercent =
        ((exitPrice - executedEntryPrice) / executedEntryPrice) * 100;
    } else {
      pnl = (executedEntryPrice - exitPrice) * (tradeSize / executedEntryPrice);
      pnlPercent =
        ((executedEntryPrice - exitPrice) / executedEntryPrice) * 100;
    }

    // Mettre à jour le capital
    const oldCapital = this.testCapital;
    this.testCapital += pnl;

    // Mettre à jour le peak pour drawdown
    if (this.testCapital > this.peakCapital) {
      this.peakCapital = this.testCapital;
    }

    const drawdown =
      ((this.peakCapital - this.testCapital) / this.peakCapital) * 100;

    // Créer l'objet trade
    const trade = {
      timestamp: new Date().toLocaleTimeString(),
      direction,
      entryPrice: executedEntryPrice.toFixed(2),
      exitPrice: exitPrice.toFixed(2),
      size: tradeSize.toFixed(2),
      pnl: pnl.toFixed(2),
      pnlPercent: pnlPercent.toFixed(2),
      oldCapital: oldCapital.toFixed(2),
      newCapital: this.testCapital.toFixed(2),
      drawdown: drawdown.toFixed(2),
      confidence: signal.confidence.toFixed(0),
      reason: signal.reason,
    };

    this.testTrades.push(trade);

    return trade;
  }

  displayTestStatus() {
    console.log("\n" + "═".repeat(60));
    console.log("💰 ÉTAT DE LA LIQUIDITÉ".yellow.bold);
    console.log("═".repeat(60));

    const totalPnl = (this.testCapital - this.initialTestCapital).toFixed(2);
    const totalPnlPercent = (
      ((this.testCapital - this.initialTestCapital) / this.initialTestCapital) *
      100
    ).toFixed(2);
    const currentDrawdown = (
      ((this.peakCapital - this.testCapital) / this.peakCapital) *
      100
    ).toFixed(2);

    console.log(`Capital initial: ${this.initialTestCapital} €`.cyan);
    console.log(`Capital actuel: ${this.testCapital.toFixed(2)} €`.green);
    console.log(
      `P&L Total: ${totalPnl > 0 ? "+" : ""}${totalPnl} € (${totalPnlPercent}%)`
        .green,
    );
    console.log(`Peak capital: ${this.peakCapital.toFixed(2)} €`.yellow);
    console.log(`Drawdown actuel: ${currentDrawdown}%`.red);
    console.log(`Trades en cours: ${this.openTrades.size}`.magenta);
    console.log(`Trades terminés: ${this.completedTrades.length}`.cyan);
  }

  displayLastTrades(limit = 5) {
    if (this.completedTrades.length === 0) return;

    console.log("\n" + "═".repeat(60));
    console.log("📊 DERNIERS TRADES RÉSOLUS".yellow.bold);
    console.log("═".repeat(60));

    const tradesToShow = this.completedTrades.slice(-limit);

    tradesToShow.forEach((trade, i) => {
      const pnlColor = trade.pnl > 0 ? "green" : "red";
      const winEmoji = trade.isWinner ? "🏆" : "💔";

      console.log(
        `\n${winEmoji} Trade #${this.completedTrades.length - limit + i + 1}:`
          .cyan,
      );
      console.log(`  Fenêtre: ${trade.windowStart} → ${trade.windowEnd}`);
      console.log(
        `  Direction: ${trade.direction === "Up" ? "🔼 UP" : "🔽 DOWN"}`,
      );
      console.log(
        `  Prix BTC début: ${trade.windowStartPrice.toFixed(2)} → fin: ${trade.windowEndPrice.toFixed(2)}`,
      );
      console.log(
        `  Résultat: ${trade.outcome} → ${trade.isWinner ? "✅ GAGNÉ" : "❌ PERDU"}`,
      );
      console.log(
        `  Parts: ${trade.shares.toFixed(2)} @ ${(trade.entryPrice * 100).toFixed(1)}¢`,
      );
      console.log(`  Coût: ${trade.entryCost.toFixed(2)} USDC`.gray);
      console.log(
        `  P&L: ${trade.pnl > 0 ? "+" : ""}${trade.pnl.toFixed(2)} USDC`[
          pnlColor
        ],
      );
      console.log(
        `  Capital: ${trade.oldCapital.toFixed(2)} → ${trade.newCapital.toFixed(2)} USDC`
          .cyan,
      );
    });
  }

  resetDailyCounter() {
    this.tradesToday = 0;
    this.dailyResetTime = new Date();
    this.dailyResetTime.setHours(0, 0, 0, 0);

    // Planifier le reset quotidien
    setInterval(() => {
      const now = new Date();
      if (now.getDate() !== this.dailyResetTime.getDate()) {
        this.tradesToday = 0;
        this.dailyResetTime = now;
        console.log("📅 Compteur quotidien réinitialisé".cyan);
      }
    }, 60000); // Vérifier chaque minute
  }

  start() {
    if (this.isRunning) {
      console.log("⚠️ Bot déjà en cours d'exécution".yellow);
      return;
    }

    this.isRunning = true;
    console.log("✅ Bot démarré avec succès".green);
    console.log(`📅 Heure système: ${new Date().toLocaleTimeString()}`);
    console.log(
      `⏰ Vérification toutes les 5 secondes pour capter les débuts de fenêtre`,
    );

    // Vérification toutes les 5 secondes
    setInterval(async () => {
      await this.executeStrategy();
    }, 5000); // 5 secondes
  }

  stop() {
    this.isRunning = false;
    console.log("🛑 Bot arrêté".red);
  }

  async checkMarketConditions() {
    try {
      const [orderBook, averageVolume, volatility, liquidity] =
        await Promise.all([
          this.binance.getOrderBook(),
          this.binance.getAverageVolume(),
          this.binance.calculateVolatility(),
          this.polymarket.getMarketLiquidity(),
        ]);

      return {
        orderBook,
        averageVolume,
        volatility,
        liquidity: liquidity.totalLiquidity,
        spread: liquidity.spread,
        timestamp: Date.now(),
        estimateSlippage: (positionSize) => {
          return this.slippageCalculator.estimatePositionSlippage(
            positionSize,
            averageVolume,
            volatility,
          );
        },
      };
    } catch (error) {
      logger.error("Erreur check market conditions:", error);
      return null;
    }
  }

  // À AJOUTER dans la classe PolymarketBot (vers la fin, avant la dernière accolade)
  getCurrentPolymarketWindow() {
    const now = new Date();
    const minutes = now.getMinutes();
    const seconds = now.getSeconds();
    const milliseconds = now.getMilliseconds();

    // Calculer le début de la fenêtre de 5 minutes en cours
    const windowStartMinute = Math.floor(minutes / 5) * 5;

    const windowStart = new Date(now);
    windowStart.setMinutes(windowStartMinute, 0, 0);
    windowStart.setMilliseconds(0);

    const windowEnd = new Date(windowStart);
    windowEnd.setMinutes(windowStartMinute + 5, 0, 0);

    // Calculer le temps écoulé depuis le début de la fenêtre (en secondes, avec décimales)
    const secondsSinceStart =
      (minutes - windowStartMinute) * 60 + seconds + milliseconds / 1000;

    // On considère qu'on est en début de fenêtre pendant les 30 premières secondes
    const isWindowStart = secondsSinceStart >= 0 && secondsSinceStart < 30;

    // Calculer le temps restant
    const remainingSeconds = 5 * 60 - secondsSinceStart;

    // Vérifier que la fenêtre est valide (pas dans le passé)
    const startTimestamp = windowStart.getTime();
    const nowTimestamp = now.getTime();
    const isValidWindow =
      Math.abs(nowTimestamp - startTimestamp) < 10 * 60 * 1000; // 10 minutes max

    return {
      start: windowStart,
      end: windowEnd,
      startTime: windowStart.toLocaleTimeString("fr-FR", { hour12: false }),
      endTime: windowEnd.toLocaleTimeString("fr-FR", { hour12: false }),
      secondsSinceStart: secondsSinceStart.toFixed(1),
      remainingSeconds: Math.max(0, Math.floor(remainingSeconds)),
      isWindowStart: isWindowStart && isValidWindow,
      isValid: isValidWindow,
      startMinutes: windowStartMinute,
      currentMinutes: minutes,
    };
  }

  async executeStrategy() {
    try {
      const now = new Date();
      const currentTime = now.getTime();

      // Récupérer les données
      const candles = await this.binance.getCandles("BTC/USDT", "5m", 5);
      const currentPrice = candles[candles.length - 1].close;

      // ✅ Récupérer les prix Polymarket SEULEMENT si nécessaire
      let polymarketPrices = null;
      if (this.openTrades && this.openTrades.length > 0) {
        polymarketPrices = await this.polymarket.getMarketPrices(
          config.polymarket.marketId,
        );
      }

      // 1. Résoudre les trades avec les prix actuels
      const resolved = await this.resolveTrades(
        currentTime,
        currentPrice,
        polymarketPrices,
      );

      // 2. Fenêtre actuelle
      const window = this.getCurrentPolymarketWindow();
      const windowId = `${window.startTime}_${window.endTime}`;

      if (this.tradedWindows.has(windowId)) {
        return;
      }

      // 4. Analyse du signal
      const fullCandles = await this.binance.getCandles("BTC/USDT", "5m", 100);
      const signal = this.strategy.analyze({ candles: fullCandles });

      console.log(`Prix BTC: ${currentPrice.toFixed(2)} USDT`);
      console.log(`Signal: ${signal.signal}`);
      console.log(`Confiance: ${signal.confidence.toFixed(1)}%`);

      // 5. Trade forcé en mode test (optionnel)

      // 6. Ouvrir le trade si signal valide
      if (signal.signal !== "wait") {
        // Double vérification avant d'ouvrir
        if (!this.tradedWindows.has(windowId)) {
          await this.openTestTrade(signal, currentPrice, window);
        }
      } else {
        console.log(`⏸️ Pas de signal`);
      }

      // 7. Afficher l'état
      console.log(`\n📊 Trades en cours: ${this.openTrades?.length || 0}`);
      console.log(`📊 Trades terminés: ${this.completedTrades?.length || 0}`);
      console.log(`💰 Capital: ${this.testCapital.toFixed(2)} USDC`);
    } catch (error) {
      console.error("❌ Erreur dans executeStrategy:", error);
    }
  }

  getCurrentTimestamp() {
    const now = new Date();
    const year = now.getUTCFullYear();
    const month = (now.getUTCMonth() + 1).toString().padStart(2, "0");
    const day = now.getUTCDate().toString().padStart(2, "0");
    const hour = now.getUTCHours().toString().padStart(2, "0");
    const minute = (Math.floor(now.getUTCMinutes() / 5) * 5)
      .toString()
      .padStart(2, "0");
    return `${year}${month}${day}${hour}${minute}`;
  }

  cleanOldWindows() {
    const now = new Date();
    const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);

    let cleaned = 0;
    for (const windowId of this.tradedWindows) {
      // Extraire l'heure de début de la fenêtre (format: "HH:MM:SS_HH:MM:SS")
      const startTimeStr = windowId.split("_")[0];
      const [hours, minutes, seconds] = startTimeStr.split(":").map(Number);

      const windowDate = new Date(now);
      windowDate.setHours(hours, minutes, seconds, 0);

      if (windowDate < oneHourAgo) {
        this.tradedWindows.delete(windowId);
        cleaned++;
      }
    }

    if (cleaned > 0) {
      console.log(
        `🧹 Nettoyage: ${cleaned} vieille(s) fenêtre(s) supprimée(s)`,
      );
    }
  }

  async openTestTrade(signal, currentPrice, window) {
    // ─── Initialisation de sécurité ───────────────────────────────────────────
    this.polymarket.upTokenId = null;
    this.polymarket.downTokenId = null;
    if (!this.openTrades) this.openTrades = [];
    if (!this.tradedWindows) {
      console.log("⚠️ Initialisation tradedWindows dans openTestTrade");
      this.tradedWindows = new Set();
    }

    const windowId = `${window.startTime}_${window.endTime}`;

    // ─── 1. Vérifier confiance AVANT de bloquer la fenêtre ────────────────────
    if (signal.confidence < 60) {
      console.log(
        `   ⚠️ Confiance trop faible: ${signal.confidence.toFixed(1)}% - fenêtre non consommée`,
      );
      return null;
    }

    // ─── 2. Vérification unicité fenêtre ──────────────────────────────────────
    if (this.tradedWindows.has(windowId)) {
      console.log(`\n⛔ BLOQUÉ - Fenêtre ${windowId} déjà tradée!`.red);
      return null;
    }

    // ─── 3. Marquer la fenêtre (seulement si on va vraiment trader) ───────────
    this.tradedWindows.add(windowId);
    console.log(
      `\n✅ Fenêtre ${windowId} marquée (taille set: ${this.tradedWindows.size})`,
    );

    const tradeSize = this.testCapital * 0.02;
    const direction = signal.signal === "BUY" ? "Up" : "Down";

    // ─── 4. Récupération du prix d'entrée réel ────────────────────────────────
    let entryPrice;
    let priceSource = "REAL";
    let spread = null;

    // 👇 REMPLACE tout l'ancien bloc try/catch orderbook par ceci :
    try {
      const prices = await this.polymarket.getMarketPrices(
        config.polymarket.marketId,
      );

      if (prices) {
        entryPrice = direction === "Up" ? prices.bestAsk : prices.bestAsk;
        priceSource = "CLOB_BEST_ASK";
        spread = prices.bestAsk - prices.bestBid;

        console.log(
          `   📊 UP: ${(prices.up * 100).toFixed(1)}¢ | DOWN: ${(prices.down * 100).toFixed(1)}¢`,
        );
        console.log(
          `   📊 bestBid: ${prices.bestBid} | bestAsk: ${prices.bestAsk} | Spread: ${(spread * 100).toFixed(1)}¢`,
        );
      } else {
        throw new Error("prices null");
      }
    } catch (error) {
      entryPrice = Math.max(0.2, Math.min(0.8, signal.confidence / 100));
      priceSource = "SIMULATED";
      console.log(`   ⚠️ Prix simulé: ${(entryPrice * 100).toFixed(1)}¢`);
    }

    const shares = tradeSize / entryPrice;

    // ─── 5. Calcul des timestamps ──────────────────────────────────────────────
    const now = new Date();

    const parseTime = (timeStr) => {
      const [h, m, s] = timeStr.split(":").map(Number);
      const d = new Date(now);
      d.setHours(h, m, s, 0);
      return d;
    };

    const startDate = parseTime(window.startTime);
    const endDate = parseTime(window.endTime);

    // Ajustement jour suivant si la fenêtre est déjà passée
    if (endDate <= now) endDate.setDate(endDate.getDate() + 1);
    if (startDate <= now) startDate.setDate(startDate.getDate() + 1);

    const secondsToResolution = Math.round((endDate - now) / 1000);

    // ─── 6. Construction du trade ─────────────────────────────────────────────
    const trade = {
      id: `trade_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
      direction,
      entryPrice,
      shares,
      cost: tradeSize,
      entryTime: now.toISOString(),
      windowStart: window.startTime,
      windowEnd: window.endTime,
      windowStartTimestamp: startDate.getTime(),
      windowEndTimestamp: endDate.getTime(),
      status: "OPEN",
      confidence: signal.confidence,
      reason: signal.reason,
      entryBtcPrice: currentPrice,
      priceSource,
      spread,
      windowId,
    };

    this.openTrades.push(trade);

    // ─── 7. Logs ──────────────────────────────────────────────────────────────
    console.log(`\n✅ TRADE OUVERT !`.green);
    console.log(`   ID:           ${trade.id}`);
    console.log(`   Fenêtre:      ${windowId}`);
    console.log(
      `   Direction:    ${trade.direction === "Up" ? "🔼 UP" : "🔽 DOWN"}`,
    );
    console.log(`   Confiance:    ${signal.confidence.toFixed(1)}%`);
    console.log(
      `   Prix entrée:  ${(entryPrice * 100).toFixed(1)}¢ (${priceSource})`,
    );
    console.log(
      `   Spread:       ${spread !== null ? (spread * 100).toFixed(1) + "¢" : "N/A"}`,
    );
    console.log(`   Parts:        ${shares.toFixed(2)}`);
    console.log(`   Coût:         ${tradeSize.toFixed(2)} USDC`);
    console.log(
      `   Résolution:   ${window.endTime} (dans ${secondsToResolution}s)`,
    );
    console.log(`   BTC ouvert:   ${currentPrice.toFixed(2)} USDT`);
    console.log(`   Trades ouverts: ${this.openTrades.length}`);

    return trade;
  }

  async resolveTrades(currentTime, currentPrice, polymarketPrices) {
    if (!this.openTrades || !Array.isArray(this.openTrades)) {
      this.openTrades = [];
      return [];
    }

    if (this.openTrades.length === 0) {
      return [];
    }

    const activeMarket = await this.polymarket.getActiveMarket();
    const resolved = [];
    const remainingTrades = [];

    for (let i = 0; i < this.openTrades.length; i++) {
      const trade = this.openTrades[i];

      if (!trade || !trade.windowEndTimestamp) {
        console.log(`   ⚠️ Trade ${i} invalide, ignoré`);
        continue;
      }

      const windowEndTime = trade.windowEndTimestamp;
      const timeUntilEnd = Math.max(
        0,
        Math.round((windowEndTime - currentTime) / 1000),
      );

      // ✅ NOUVEAU : Vérifier le stop loss / take profit sur le prix Polymarket
      let shouldClose = false;
      let closeReason = "";

      let currentPolymarketPrice;

      if (polymarketPrices) {
        currentPolymarketPrice =
          trade.direction === "Up"
            ? polymarketPrices.up
            : polymarketPrices.down;

        const priceChange =
          ((currentPolymarketPrice - trade.entryPrice) / trade.entryPrice) *
          100;

        console.log(
          `   📊 Prix actuel: ${(currentPolymarketPrice * 100).toFixed(1)}¢`,
        );
        console.log(`   📊 STOP LOSS: ${process.env.STOP_LOSS_PERCENT}%`);
        console.log(`   📊 TAKE PROFIT: ${process.env.TAKE_PROFIT_PERCENT}%`);
        console.log(
          `   📊 Variation: ${priceChange > 0 ? "+" : ""}${priceChange.toFixed(1)}%`,
        );

        // ✅ CORRIGÉ : Comparaison avec valeur négative
        if (priceChange <= -parseFloat(process.env.STOP_LOSS_PERCENT)) {
          console.log(`   ⚠️ STOP LOSS déclenché (${priceChange.toFixed(1)}%)`);
          shouldClose = true;
          closeReason = "STOP_LOSS";
        }

        // ✅ Take profit (déjà bon)
        if (priceChange >= parseFloat(process.env.TAKE_PROFIT_PERCENT)) {
          console.log(
            `   🎯 TAKE PROFIT déclenché (${priceChange.toFixed(1)}%)`,
          );
          shouldClose = true;
          closeReason = "TAKE_PROFIT";
        }
      }

      // Résoudre le trade si :
      // - La fenêtre est terminée
      // - OU le stop loss/take profit est déclenché
      if (currentTime >= windowEndTime || shouldClose) {
        console.log(
          `   ✅ Résolution du trade ${trade.id} (${shouldClose ? closeReason : "fin de fenêtre"})`,
        );

        // Déterminer le prix de sortie
        let exitPrice;
        if (shouldClose) {
          // Sortie anticipée : utiliser le prix actuel du marché
          exitPrice =
            trade.direction === "Up"
              ? polymarketPrices?.up || currentPolymarketPrice
              : polymarketPrices?.down || currentPolymarketPrice;
        } else {
          // Fin de fenêtre : utiliser le prix BTC pour la résolution
          const isWinner =
            (trade.direction === "Up" && currentPrice >= trade.entryBtcPrice) ||
            (trade.direction === "Down" && currentPrice < trade.entryBtcPrice);
          exitPrice = isWinner ? 1.0 : 0.0;
        }

        // Calculer le P&L réel
        const pnl = (exitPrice - trade.entryPrice) * trade.shares;

        // Mettre à jour le capital
        const oldCapital = this.testCapital;
        this.testCapital += pnl;

        if (this.testCapital > this.peakCapital) {
          this.peakCapital = this.testCapital;
        }

        const completedTrade = {
          ...trade,
          exitPrice,
          pnl,
          exitReason: shouldClose ? closeReason : "EXPIRATION",
          oldCapital,
          newCapital: this.testCapital,
          status: "CLOSED",
          resolvedAt: new Date().toISOString(),
        };

        if (!this.completedTrades) this.completedTrades = [];
        this.completedTrades.push(completedTrade);
        resolved.push(completedTrade);

        // Log détaillé
        const pnlColor = pnl > 0 ? "🟢" : "🔴";
        console.log(
          `      ${pnlColor} P&L: ${pnl > 0 ? "+" : ""}${pnl.toFixed(2)} USDC`,
        );
        console.log(
          `      Capital: ${oldCapital.toFixed(2)} → ${this.testCapital.toFixed(2)} USDC`,
        );
      } else {
        remainingTrades.push(trade);
      }
    }

    this.openTrades = remainingTrades;

    if (resolved.length > 0) {
      console.log(
        `\n📊 Total: ${resolved.length} trade(s) résolu(s), ${this.openTrades.length} restant(s)`,
      );
    }

    return resolved;
  }

  checkBotState() {
    console.log("\n" + "=".repeat(50));
    console.log("🔍 ÉTAT DU BOT".cyan.bold);
    console.log("=".repeat(50));

    console.log(`Mode: ${this.mode}`);
    console.log(`Capital: ${this.testCapital?.toFixed(2) || 500} USDC`);
    console.log(`\n📊 openTrades:`);
    console.log(`   Existe? ${this.openTrades ? "✅" : "❌"}`);
    console.log(`   Type: ${typeof this.openTrades}`);
    console.log(
      `   Est tableau? ${Array.isArray(this.openTrades) ? "✅" : "❌"}`,
    );
    console.log(`   Longueur: ${this.openTrades?.length || 0}`);

    if (this.openTrades && this.openTrades.length > 0) {
      console.log(`\n   Détail des trades:`);
      this.openTrades.forEach((trade, i) => {
        console.log(
          `   Trade ${i}: ${trade.id} - ${trade.direction} - fin: ${trade.windowEnd}`,
        );
      });
    }

    console.log(`\n📊 completedTrades:`);
    console.log(`   Existe? ${this.completedTrades ? "✅" : "❌"}`);
    console.log(`   Longueur: ${this.completedTrades?.length || 0}`);

    console.log("=".repeat(50));
  }

  // Helper pour obtenir le prix à un moment donné
  getPriceAtTime(candles, targetTime) {
    const targetTimestamp = targetTime.getTime();
    const candle = candles.find((c) => c.timestamp >= targetTimestamp);
    return candle ? candle.open : candles[candles.length - 1].close;
  }

  /**
   * Affiche le rapport EV
   */
  async showEVReport() {
    const report = this.evCalculator.generateEVReport();

    console.log("\n" + "=".repeat(60));
    console.log("📊 RAPPORT D'EXPECTED VALUE".cyan.bold);
    console.log("=".repeat(60));

    // Résumé
    console.log("\n📈 RÉSUMÉ GÉNÉRAL:".magenta);
    console.log(`Trades totaux: ${report.summary.totalTrades}`.cyan);
    console.log(`Win Rate: ${report.summary.winRate}%`.green);
    console.log(`EV Cumulative: ${report.summary.cumulativeEV}%`.yellow);
    console.log(
      `EV Moyen par trade: ${report.summary.cumulativeEVPercent}%`.blue,
    );

    // Périodes
    console.log("\n📅 MOYENNES PAR PÉRIODE:".magenta);
    for (const [period, data] of Object.entries(report.periodAverages)) {
      if (data.trades > 0) {
        console.log(`${period}:`.cyan);
        console.log(`  - EV moyen: ${data.mean.toFixed(4)}%`.yellow);
        console.log(
          `  - Intervalle 95%: [${data.lower95.toFixed(4)}%, ${data.upper95.toFixed(4)}%]`
            .gray,
        );
        console.log(`  - Trades: ${data.trades}`.cyan);
      }
    }

    // Significativité statistique
    console.log("\n🔬 SIGNIFICATIVITÉ STATISTIQUE:".magenta);
    if (report.significance.significant) {
      console.log("✅ La stratégie est statistiquement significative".green);
    } else {
      console.log(`⚠️ ${report.significance.reason}`.yellow);
      console.log(
        `   Trades nécessaires: ${report.significance.requiredTrades}`.gray,
      );
    }
    console.log(
      `t-stat: ${report.significance.tStat?.toFixed(4) || "N/A"}`.cyan,
    );
    console.log(
      `p-value: ${report.significance.pValue?.toFixed(4) || "N/A"}`.cyan,
    );

    // Recommandation
    console.log("\n🎯 RECOMMANDATION PROCHAIN TRADE:".magenta);
    console.log(`Confiance: ${report.nextTradeRecommendation.confidence}`.cyan);
    console.log(`Conseil: ${report.nextTradeRecommendation.advice}`.yellow);
    console.log(
      `Multiplicateur de taille: ${report.nextTradeRecommendation.multiplier}x`
        .green,
    );

    console.log("\n" + "=".repeat(60));
  }

  async startOrderBookMonitor() {
    if (this.orderBookMonitor) return;

    console.log("📊 Démarrage du monitoring order book...".cyan);

    this.orderBookMonitor = await this.polymarket.watchOrderBook(
      null,
      (book) => {
        // Analyser les changements significatifs
        const spread = book.spread;
        const liquidity = book.liquidity.total;

        console.log(`[${new Date().toLocaleTimeString()}] Order book update:`);
        console.log(
          `  Spread: ${spread.toFixed(2)}% | Liquidité: $${(liquidity / 1000).toFixed(0)}K`,
        );

        // Alerte si spread s'élargit
        if (spread > 3) {
          console.log("⚠️ Spread anormalement large!".red);
        }
      },
    );
  }

  async getMarketHealth() {
    const book = await this.polymarket.getOrderBook();
    const liquidityScore =
      this.polymarketSlippage.calculateLiquidityScore(book);

    return {
      score: liquidityScore,
      spread: book.spread,
      liquidity: book.liquidity.total,
      status:
        liquidityScore > 70
          ? "HEALTHY"
          : liquidityScore > 40
            ? "WARNING"
            : "CRITICAL",
      recommendations: this.generateRecommendations(book),
    };
  }

  generateRecommendations(book) {
    const recs = [];

    if (book.spread > 2) {
      recs.push("❌ Éviter de trader - spread trop large");
    } else if (book.spread > 1) {
      recs.push("⚠️ Trading risqué - spread élevé");
    }

    if (book.liquidity.total < 50000) {
      recs.push("❌ Liquidité insuffisante");
    } else if (book.liquidity.total < 100000) {
      recs.push("⚠️ Liquidité limite");
    }

    const imbalance =
      ((book.liquidity.bids - book.liquidity.asks) /
        (book.liquidity.bids + book.liquidity.asks)) *
      100;

    if (Math.abs(imbalance) > 30) {
      recs.push(
        `📊 Fort déséquilibre ${imbalance > 0 ? "acheteur" : "vendeur"}`,
      );
    }

    return recs;
  }

  async placeTradeWithSlippage(signal, positionSize, marketConditions) {
    try {
      console.log(`\n💰 Placement ordre avec protection slippage...`.green);

      const marketData = await this.polymarket.getMarketData();

      // Ajouter les infos de liquidité
      marketData.liquidity = marketConditions.liquidity;

      // Calculer le slippage maximum acceptable
      const maxSlippage = this.slippageCalculator.calculateVolatilitySlippage(
        marketConditions.volatility,
        config.trading.slippage.market,
      );

      // Placer le pari avec gestion slippage
      const outcome = signal.signal === "BUY" ? "YES" : "NO";

      const order = await this.polymarket.placeBetWithSlippage(
        outcome,
        positionSize,
        maxSlippage,
        marketData,
      );

      // Enregistrer le slippage réel
      this.slippageHistory.push({
        timestamp: Date.now(),
        estimatedSlippage: order.estimatedSlippage,
        maxAllowed: maxSlippage,
        fillPrice: order.fillPrice,
        theoreticalPrice: signal.price,
      });

      this.tradesToday++;

      logger.info(
        `Trade placé avec slippage: ${(order.estimatedSlippage * 100).toFixed(2)}%`,
        {
          signal,
          order,
          slippage: order.estimatedSlippage,
        },
      );

      console.log(
        `✅ Ordre exécuté avec slippage ${(order.estimatedSlippage * 100).toFixed(2)}%`
          .green,
      );
      console.log(`Prix d'exécution: $${order.fillPrice.toFixed(2)}`.cyan);
    } catch (error) {
      logger.error("Erreur placement trade avec slippage:", error);
      console.error("❌ Erreur placement:", error.message);
    }
  }

  async simulateTradeWithSlippage(signal, marketConditions) {
    const positionSize = 100; // Taille simulée
    const estimatedSlippage = marketConditions.estimateSlippage(positionSize);

    console.log(`\n📝 [SIMULATION] Trade ${signal.signal}`.yellow);
    console.log(`Prix théorique: $${signal.price.toFixed(2)}`.cyan);
    console.log(
      `Slippage simulé: ${(estimatedSlippage * 100).toFixed(2)}%`.yellow,
    );

    const executedPrice =
      signal.signal === "BUY"
        ? signal.price * (1 + estimatedSlippage)
        : signal.price * (1 - estimatedSlippage);

    console.log(`Prix exécuté: $${executedPrice.toFixed(2)}`.cyan);
    console.log(
      `Impact: $${Math.abs(executedPrice - signal.price).toFixed(2)}`.magenta,
    );

    this.tradesToday++;
  }

  async calculatePositionSize(marketConditions) {
    const balance = await this.binance.getBalance("USDT");
    const baseSize = (balance * config.trading.riskPerTrade) / 100;

    // Ajuster la taille en fonction de la liquidité
    const liquidityFactor = Math.min(marketConditions.liquidity / 100000, 2);

    // Ajuster en fonction de la volatilité (réduire si forte volatilité)
    const volatilityFactor = Math.max(
      0.5,
      1 - marketConditions.volatility * 10,
    );

    // Ajuster en fonction du spread
    const spreadFactor = Math.max(0.7, 1 - marketConditions.spread * 20);

    const adjustedSize =
      baseSize * liquidityFactor * volatilityFactor * spreadFactor;

    return Math.min(adjustedSize, config.trading.maxPositionSize);
  }

  async displaySlippageStats() {
    if (this.slippageHistory.length === 0) return;

    const avgSlippage =
      this.slippageHistory.reduce((a, b) => a + b.estimatedSlippage, 0) /
      this.slippageHistory.length;
    const maxSlippage = Math.max(
      ...this.slippageHistory.map((s) => s.estimatedSlippage),
    );

    console.log("\n📊 Statistiques Slippage:".cyan);
    console.log(`Slippage moyen: ${(avgSlippage * 100).toFixed(2)}%`.yellow);
    console.log(`Slippage max: ${(maxSlippage * 100).toFixed(2)}%`.red);
    console.log(`Trades avec slippage: ${this.slippageHistory.length}`.magenta);
  }

  shouldTrade(signal) {
    // Vérifier le nombre max de trades quotidiens
    if (this.tradesToday >= config.trading.maxDailyTrades) {
      console.log("⚠️ Limite quotidienne de trades atteinte".yellow);
      return false;
    }

    // Vérifier la confiance du signal
    if (signal.confidence < 60) {
      console.log("⚠️ Confiance insuffisante".yellow);
      return false;
    }

    return this.strategy.shouldTrade(signal);
  }

  async placeTrade(signal) {
    try {
      console.log(`\n💰 Placement d'un ordre ${signal.signal}...`.green);

      const marketData = await this.polymarket.getMarketData();

      // Calculer la taille de la position
      const balance = await this.binance.getBalance("USDT");
      const positionSize = (balance * config.trading.riskPerTrade) / 100;

      // Déterminer l'outcome (YES pour haussier, NO pour baissier)
      const outcome = signal.signal === "BUY" ? "YES" : "NO";

      // Prix basé sur le marché actuel
      const price = marketData.outcomes[outcome]?.price || 0.5;

      // Placer le pari
      const order = await this.polymarket.placeBet(
        outcome,
        positionSize,
        price,
      );

      this.tradesToday++;

      logger.info(`Trade placé: ${signal.signal} ${positionSize} USDT`, {
        signal,
        order,
        tradesToday: this.tradesToday,
      });

      console.log(`✅ Ordre placé avec succès!`.green);
      console.log(`ID: ${order.id}`.gray);

      // Configurer stop loss et take profit
      await this.setupRiskManagement(order, signal);
    } catch (error) {
      logger.error("Erreur placement trade:", error);
      console.error("❌ Erreur placement:", error.message);
    }
  }

  async setupRiskManagement(order, signal) {
    // Dans un environnement réel, vous surveilleriez le prix
    // et fermeriez la position si nécessaire
    const stopLoss = signal.price * (1 - config.trading.stopLossPercent / 100);
    const takeProfit =
      signal.price * (1 + config.trading.takeProfitPercent / 100);

    console.log(`Stop Loss: ${stopLoss.toFixed(2)} USDT`.red);
    console.log(`Take Profit: ${takeProfit.toFixed(2)} USDT`.green);

    // Ici vous pourriez mettre en place un système de surveillance
    // pour fermer la position automatiquement
  }

  simulateTrade(signal) {
    console.log(`\n📝 [SIMULATION] Trade ${signal.signal}`.yellow);
    console.log(`Prix d'entrée: ${signal.price.toFixed(2)}`.cyan);
    console.log(
      `Stop Loss simulé: ${(signal.price * (1 - config.trading.stopLossPercent / 100)).toFixed(2)}`
        .red,
    );
    console.log(
      `Take Profit simulé: ${(signal.price * (1 + config.trading.takeProfitPercent / 100)).toFixed(2)}`
        .green,
    );
    this.tradesToday++;
  }

  async runBacktest() {
    console.log("\n📊 Mode BACKTEST activé".cyan);

    const backtest = new BacktestEngine(this.strategy, this.binance);
    const results = await backtest.run(500, 7);

    return results;
  }

  cleanupOldTrades() {
    const now = Date.now();
    const oneHour = 60 * 60 * 1000;

    if (this.completedTrades) {
      const oldCount = this.completedTrades.length;
      this.completedTrades = this.completedTrades.filter((t) => {
        const resolvedTime = new Date(t.resolvedAt).getTime();
        return now - resolvedTime < oneHour;
      });
      if (this.completedTrades.length !== oldCount) {
        console.log(
          `🧹 Nettoyage: ${oldCount - this.completedTrades.length} vieux trades supprimés`,
        );
      }
    }
  }
}

// Gestion des arguments de ligne de commande
program
  .version("1.0.0")
  .option("-m, --mode <type>", "Mode d'exécution: backtest, test, live", "test")
  .option("--ev-report", "Afficher le rapport EV")
  .parse(process.argv);

const options = program.opts();

// Lancer le bot selon le mode
const bot = new PolymarketBot(options.mode);

if (options.evReport) {
  const bot = new PolymarketBot("test");
  bot.showEVReport().then(() => process.exit(0));
} else if (options.mode === "backtest") {
  bot.runBacktest();
} else {
  bot.start();

  // Gestion propre de l'arrêt
  process.on("SIGINT", () => {
    console.log("\n\n🛑 Arrêt du bot...".yellow);
    bot.stop();
    process.exit(0);
  });

  process.on("SIGTERM", () => {
    console.log("\n\n🛑 Arrêt du bot...".yellow);
    bot.stop();
    process.exit(0);
  });
}
