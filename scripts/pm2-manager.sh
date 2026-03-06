#!/bin/bash

# Couleurs pour les messages
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
APP_NAME="polymarket-bot"
PM2_CONFIG="ecosystem.config.js"

show_menu() {
    clear
    echo -e "${BLUE}╔════════════════════════════════════╗${NC}"
    echo -e "${BLUE}║    GESTIONNAIRE PM2 - BOT POLYMARKET  ║${NC}"
    echo -e "${BLUE}╚════════════════════════════════════╝${NC}"
    echo ""
    echo "1) 🚀 Démarrer le bot (production)"
    echo "2) 🧪 Démarrer le bot (test)"
    echo "3) 📊 Démarrer le bot (backtest)"
    echo "4) 🛑 Arrêter le bot"
    echo "5) 🔄 Redémarrer le bot"
    echo "6) 📋 Voir les logs"
    echo "7) 📈 Monitoring en temps réel"
    echo "8) 📊 Statut des processus"
    echo "9) 💾 Sauvegarder la configuration"
    echo "10) 🔌 Configurer le démarrage automatique"
    echo "11) 🗑️ Supprimer le bot"
    echo "12) 📁 Nettoyer les logs"
    echo "13) 🔍 Analyser les performances"
    echo "14) ⚡ Mettre à jour le bot"
    echo "0) ❌ Quitter"
    echo ""
}

start_bot() {
    local mode=$1
    case $mode in
        "production")
            echo -e "${GREEN}Démarrage en mode PRODUCTION...${NC}"
            pm2 start $PM2_CONFIG --env production
            ;;
        "test")
            echo -e "${YELLOW}Démarrage en mode TEST...${NC}"
            pm2 start $PM2_CONFIG --env test
            ;;
        "backtest")
            echo -e "${BLUE}Démarrage en mode BACKTEST...${NC}"
            pm2 start $PM2_CONFIG --env backtest
            ;;
    esac
    sleep 2
}

show_logs() {
    echo -e "${GREEN}Affichage des logs (Ctrl+C pour quitter)${NC}"
    pm2 logs $APP_NAME
}

show_monitoring() {
    echo -e "${GREEN}Monitoring en temps réel (q pour quitter)${NC}"
    pm2 monit
}

show_status() {
    echo -e "${BLUE}Statut des processus:${NC}"
    pm2 status
    echo ""
    echo -e "${BLUE}Ressources utilisées:${NC}"
    pm2 prettylist | grep -E "memory|cpu"
}

setup_startup() {
    echo -e "${YELLOW}Configuration du démarrage automatique...${NC}"
    pm2 startup
    pm2 save
    echo -e "${GREEN}Démarrage automatique configuré!${NC}"
}

clean_logs() {
    echo -e "${YELLOW}Nettoyage des logs...${NC}"
    npm run logs:clean
    pm2 flush
    echo -e "${GREEN}Logs nettoyés!${NC}"
}

analyze_performance() {
    echo -e "${BLUE}Analyse des performances...${NC}"
    
    # Statistiques CPU/Mémoire
    echo "📊 Consommation ressources:"
    pm2 prettylist | jq '.[0] | {name, cpu, memory, uptime, restarts}'
    
    # Logs des dernières 24h
    echo ""
    echo "📈 Derniers trades:"
    tail -n 50 logs/combined.log | grep -E "Trade|Signal|EV" | tail -20
    
    # Erreurs récentes
    echo ""
    echo "⚠️ Erreurs récentes:"
    tail -n 20 logs/error.log 2>/dev/null || echo "Aucune erreur"
}

update_bot() {
    echo -e "${YELLOW}Mise à jour du bot...${NC}"
    
    # Arrêter le bot
    pm2 stop $APP_NAME
    
    # Pull les dernières modifications
    git pull origin main
    
    # Installer les dépendances
    npm install
    
    # Redémarrer
    pm2 restart $APP_NAME
    
    echo -e "${GREEN}Bot mis à jour et redémarré!${NC}"
}

# Boucle principale
while true; do
    show_menu
    read -p "Choisissez une option: " choice
    
    case $choice in
        1) start_bot "production" ;;
        2) start_bot "test" ;;
        3) start_bot "backtest" ;;
        4) 
            echo -e "${RED}Arrêt du bot...${NC}"
            pm2 stop $APP_NAME
            ;;
        5)
            echo -e "${YELLOW}Redémarrage du bot...${NC}"
            pm2 restart $APP_NAME
            ;;
        6) show_logs ;;
        7) show_monitoring ;;
        8) show_status ;;
        9)
            echo -e "${GREEN}Sauvegarde de la configuration...${NC}"
            pm2 save
            ;;
        10) setup_startup ;;
        11)
            echo -e "${RED}Suppression du bot...${NC}"
            pm2 delete $APP_NAME
            ;;
        12) clean_logs ;;
        13) analyze_performance ;;
        14) update_bot ;;
        0) 
            echo -e "${BLUE}Au revoir!${NC}"
            exit 0
            ;;
        *)
            echo -e "${RED}Option invalide!${NC}"
            sleep 2
            ;;
    esac
    
    if [ $choice -ne 6 ] && [ $choice -ne 7 ]; then
        echo ""
        read -p "Appuyez sur Entrée pour continuer..."
    fi
done