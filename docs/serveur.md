# Votre copie privée

Le site complet, sur votre machine, visible par vous seul grâce à Tailscale. Il se fabrique lui-même à partir des données publiques et se met à jour tous les 30 jours. Il ne dépend pas de GitHub : il continue si le dépôt devient privé ou si le site public ferme.

## Ce qu'il faut

- Une machine toujours allumée, avec [Docker](https://docs.docker.com/engine/install/) et `git` : mini-ordinateur, NAS, vieux portable ou serveur loué.
- 4 Go de mémoire et 15 Go de disque libres.
- [Tailscale](https://tailscale.com/download) sur cette machine, et sur chaque appareil qui consultera le site, avec le même compte.

## Installer

```bash
git clone https://github.com/tortachi/carte-dvf.git
cd carte-dvf/serveur
docker compose up -d --build
sudo tailscale serve --bg 8080
```

La dernière commande affiche l'adresse du site, de la forme `https://machine.votre-reseau.ts.net`. La première fois, Tailscale peut vous demander d'activer le HTTPS : suivez le lien qu'il donne.

Une page d'attente s'affiche pendant la première fabrication. Pour la suivre : `docker compose logs -f fabrique`.

Indiquez ensuite cette adresse dans un fichier `serveur/.env`, puis relancez `docker compose up -d` :

```
SITE_URL=https://machine.votre-reseau.ts.net/
```

## Qui peut voir le site

- **Vous seul**, depuis vos appareils connectés à Tailscale. Le site n'écoute que sur la machine elle-même (`127.0.0.1`) : aucun port à ouvrir sur la box.
- N'utilisez pas `tailscale funnel` : cette commande rend un site public.
- Si vous partagez votre réseau Tailscale avec d'autres personnes, elles verront aussi le site. Limitez l'accès dans les règles de Tailscale.
- Le HTTPS de Tailscale inscrit le nom de la machine dans un registre public de certificats. Choisissez un nom neutre ; le contenu, lui, reste privé.
- Votre navigateur interroge toujours en direct l'IGN, l'ADEME, Géorisques et d'autres services publics pour le fond de carte et les fiches. Ils voient votre adresse IP et l'adresse du site, comme avec la version publique.

## Mettre à jour le programme

```bash
cd carte-dvf && git pull && cd serveur && docker compose up -d --build
```

Si le dépôt devient privé, `git` demandera de vous connecter à GitHub ; le site, lui, continue sans rien demander.

Seules les données dont le script a changé sont relues. Le site reste ouvert pendant ce temps.

## Réglages (`serveur/.env`)

| Nom | Rôle | Par défaut |
| --- | --- | --- |
| `SITE_URL` | adresse du site, avec la barre finale | `http://localhost:8080/` |
| `JOURS` | jours entre deux mises à jour des données | 30 |
| `COEURS` | cœurs employés ; moins il y en a, moins il faut de mémoire | 2 |
| `PORT` | port sur la machine | 8080 |

## En cas de souci

- **Une source est en panne** : la version précédente reste servie, nouvel essai six heures plus tard.
- **Refaire tout de suite** : `docker compose restart fabrique`.
- **Tout effacer** : `docker compose down -v`. Rien n'est à sauvegarder, tout se refabrique ; vos biens enregistrés sont dans votre navigateur, pas sur le serveur.
