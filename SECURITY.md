# Politique de sécurité — Coach-Mass-KVES

© KVES

## Versions prises en charge
Seule la dernière version publiée (voir Plus > À propos dans l'application) reçoit les correctifs de sécurité.

## Signaler une faille
- Dans l'application : Plus > Boîte à avis (le message est chiffré avant l'envoi), type « Problème ».
- Sur GitHub : onglet **Security** du dépôt > **Report a vulnerability** (signalement privé), si l'option est activée.

Merci de ne pas publier la faille avant qu'elle soit corrigée. Précise : la version, l'appareil, et les étapes pour reproduire.

## Ce que l'application fait pour te protéger
- Aucune bibliothèque externe, aucun script ni police chargés depuis Internet, aucune statistique de suivi.
- Tes données restent sur ton téléphone ; seuls les avis que tu envoies toi-même sont transmis, chiffrés (ECDH P-256 + AES-256-GCM).
- Politique de sécurité de contenu (CSP) stricte et nettoyage des données importées depuis une sauvegarde.

## Limites connues
- Sans mot de passe (depuis la 20.6), les données sont chiffrées en AES-256-GCM avec une clé d'appareil non exportable, gardée dans IndexedDB. Elle ne protège pas contre une personne qui ouvre l'application sur l'appareil, et si cette clé est perdue, les données ne sont plus lisibles : garde une sauvegarde à jour. Si Web Crypto ou IndexedDB manque, les données restent en clair. Avec un mot de passe (depuis la 20.4), elles sont chiffrées : PBKDF2-SHA256 600 000 itérations, AES-256-GCM (données, copie de sécurité, copies automatiques, photos). Le nombre de séances et de jours de chaque copie automatique reste lisible, pour la liste des copies.
- La clé des données reste en mémoire tant que l'application est ouverte, même quand l'écran se verrouille après une minute d'absence.
- Les sauvegardes et les exports de photos peuvent être chiffrés (Réglages > Sauvegarde > Exporter chiffré : PBKDF2-SHA256, AES-256-GCM), mais restent en clair si tu choisis l'export normal. Phrase secrète oubliée = fichier irrécupérable.
- L'identité de l'expéditeur d'un avis n'est pas vérifiée.
