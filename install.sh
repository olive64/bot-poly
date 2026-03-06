#!/bin/bash

echo "🚀 Installation du bot Polymarket avec PM2..."

# Vérifier Node.js
if ! command -v node &> /dev/null; then
    echo "❌ Node.js non installé"
    exit 1
fi

# Nettoyer l'installation précédente
echo "🧹 Nettoyage de l'installation précédente..."
rm -rf node_modules package-lock.json

# Installer PM2 globalement si nécessaire
if ! command -v pm2 &> /dev/null; then
    echo "📦 Installation de PM2..."
    npm install -g pm2
fi

# Installer les dépendances
echo "📦 Installation des dépendances du projet..."
npm install

# Créer les dossiers de logs
echo "📁 Création des dossiers de logs..."
mkdir -p logs/pm2
chmod 755 logs

# Vérifier la configuration
echo "🔍 Vérification de la configuration..."
if [ ! -f .env ]; then
    echo "⚠️  Fichier .env non trouvé. Création depuis .env.example..."
    cp .env.example .env
    echo "❌ Veuillez éditer le fichier .env avec vos clés API"
    exit 1
fi

# Tester la configuration
echo "✅ Test de la configuration..."
node -e "require('./src/config')" 2>/dev/null
if [ $? -eq 0 ]; then
    echo "✅ Configuration valide"
else
    echo "❌ Configuration invalide - Vérifiez votre fichier .env"
    exit 1
fi

echo ""
echo "✅ Installation terminée avec succès!"
echo ""
echo "Commandes disponibles:"
echo "  npm run test        # Mode test"
echo "  npm run backtest     # Mode backtest"
echo "  npm run live        # Mode live"
echo "  npm run pm2:start   # Démarrer avec PM2"
echo "  npm run pm2:logs    # Voir les logs"
echo "  npm run pm2:monit   # Monitoring"
echo ""
echo "📁 Logs disponibles dans: ./logs/"