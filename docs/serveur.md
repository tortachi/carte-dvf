# Votre copie privée

Le site complet, sur votre machine, visible par vous seul grâce à Tailscale. Il se fabrique lui-même à partir des données publiques et les relit tous les 30 jours. Il ne dépend pas de GitHub : il continue si le dépôt devient privé ou si le site public ferme.

Écrit pour un NUC ou une autre machine sous Linux, avec Docker et Tailscale déjà installés.

## 1. Vérifier la machine

```bash
docker compose version   # doit afficher une version 2 ou plus
tailscale status         # doit lister vos appareils
free -h                  # 4 Go de mémoire au moins
df -h ~                  # 20 Go libres au moins
sudo tailscale serve status
```

Si la dernière commande montre un service déjà en place, l'étape 3 pourrait le remplacer : lisez d'abord [Tailscale Serve sert déjà à autre chose](#tailscale-serve-sert-déjà-à-autre-chose).

## 2. Lancer le site

```bash
git clone https://github.com/tortachi/carte-dvf.git
cd carte-dvf/serveur
docker compose up -d --build
```

La fabrication commence aussitôt. Lors de l'essai, elle a pris 16 minutes et 2,6 Go de mémoire au plus fort, plus environ 3 minutes pour les copies décrites plus bas ; comptez davantage sur une petite machine. Pour la suivre :

```bash
docker compose logs -f fabrique   # Ctrl + C pour quitter, la fabrication continue
```

Elle est finie quand s'affiche « Site à jour ».

## 3. Le relier à Tailscale

```bash
sudo tailscale serve --bg 8080
```

La commande affiche l'adresse du site, de la forme `https://nuc.votre-reseau.ts.net`. La première fois, Tailscale peut demander d'activer le HTTPS : suivez le lien qu'il donne. Ce réglage reste après un redémarrage.

## 4. Donner son adresse au site

Toujours dans `carte-dvf/serveur`, en remplaçant l'adresse par la vôtre :

```bash
echo 'SITE_URL=https://nuc.votre-reseau.ts.net/' > .env
docker compose up -d
```

Ouvrez ensuite l'adresse sur un appareil où Tailscale est activé.

## Qui peut voir le site

- **Vous seul**, depuis vos appareils connectés à Tailscale. Le site n'écoute que sur la machine elle-même (`127.0.0.1`) : aucun port à ouvrir sur la box.
- N'utilisez pas `tailscale funnel` : cette commande rend un site public.
- Si vous partagez votre réseau Tailscale avec d'autres personnes, elles verront aussi le site. Limitez l'accès dans les règles de Tailscale.
- Le HTTPS de Tailscale inscrit le nom de la machine dans un registre public de certificats. Choisissez un nom neutre ; le contenu, lui, reste privé.
- Votre navigateur interroge toujours en direct l'IGN, l'ADEME, Géorisques et d'autres services publics pour le fond de carte et une partie des fiches ([voir le détail](#ce-qui-est-gardé-chez-vous)). Ils voient votre adresse IP et l'adresse du site, comme avec la version publique.

## Ce qui est gardé chez vous

Votre copie contient tout ce que contient le site public, et trois sources de plus, trop lourdes pour lui :

| Source | Place | Ce que cela change |
| --- | --- | --- |
| Permis de construire depuis 2013 | 380 Mo | réponse immédiate, au lieu d'une dizaine de secondes |
| Carte des sols argileux | 120 Mo | s'affiche même si data.gouv.fr est en panne |
| Écoles, résultats, collèges de secteur | 35 Mo | s'affichent même si l'Éducation nationale est en panne |

La fiche d'une parcelle indique la date de la copie des écoles et des permis. Si une copie manque ou ne se lit pas, le site interroge le service en direct pour ces deux sources.

Restent demandés en direct : le fond de carte, la recherche d'adresse, l'urbanisme, les risques à l'adresse et les diagnostics énergétiques. Le collège de secteur a aussi besoin du service d'adresses de l'IGN pour connaître la rue.

## Au quotidien

| Pour | Commande, dans `carte-dvf/serveur` |
| --- | --- |
| Mettre à jour le programme | `git pull && docker compose up -d --build` |
| Voir si tout va bien | `docker compose ps` |
| Lire les derniers messages | `docker compose logs --tail 50 fabrique` |
| Arrêter, puis relancer | `docker compose stop`, puis `docker compose start` |
| Couper l'accès par Tailscale | `sudo tailscale serve reset` (retire tous les services de la machine) |
| Tout effacer | `docker compose down -v` |

Une mise à jour ne relit que les données dont le script a changé, et le site reste ouvert pendant ce temps. Si le dépôt devient privé, `git` demandera de vous connecter à GitHub ; le site, lui, continue sans rien demander.

Rien n'est à sauvegarder : tout se refabrique. Vos biens enregistrés sont dans votre navigateur, pas sur le serveur.

## Réglages

Dans `serveur/.env`, une ligne par réglage, puis `docker compose up -d`.

| Nom | Rôle | Par défaut |
| --- | --- | --- |
| `SITE_URL` | adresse du site, avec la barre finale | `http://localhost:8080/` |
| `JOURS` | jours entre deux lectures des données | 30 |
| `COEURS` | cœurs employés ; moins il y en a, moins il faut de mémoire | 2 |
| `PORT` | port sur la machine | 8080 |

## En cas de souci

### Le port 8080 est déjà pris

```bash
echo 'PORT=8090' >> .env
docker compose up -d
sudo tailscale serve --bg 8090
```

### Tailscale Serve sert déjà à autre chose

Donnez au site son propre port HTTPS, sans toucher à l'existant :

```bash
sudo tailscale serve --bg --https=8443 8080
```

L'adresse devient `https://nuc.votre-reseau.ts.net:8443/` ; indiquez-la aussi dans `SITE_URL`.

### « Mise à jour manquée » dans les messages

Une source publique était en panne. La version précédente reste servie, et un nouvel essai a lieu six heures plus tard, sans refaire ce qui a réussi. Pour réessayer tout de suite : `docker compose restart fabrique`.

### « Copie … non actualisée » dans les messages

La source ne répondait pas. La copie précédente reste en service et le site fonctionne. Elle sera retentée à la prochaine lecture ; pour réessayer tout de suite : `docker compose restart fabrique`.

### La fabrication s'arrête sans explication

La mémoire manque sans doute. Ajoutez `COEURS=1` dans `.env`, puis `docker compose up -d`.
