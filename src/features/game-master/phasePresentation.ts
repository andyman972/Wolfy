import type { EnginePhase } from '../../engine/types';
import type { ActionKind } from '../../types/actions';

export interface PhasePresentation {
  eyebrow: string;
  title: string;
  instruction: string;
  actionLabel: string;
  role: 'cupid' | 'wild_child' | 'seer' | 'savior' | 'werewolf' | 'witch' | 'raven' | 'hunter' | 'all' | null;
  actionKind: ActionKind | null;
}

export const PHASE_PRESENTATION: Record<EnginePhase, PhasePresentation> = {
  ROLE_DISTRIBUTION: {
    eyebrow: 'Préparation',
    title: 'Distribution des rôles',
    instruction: 'Vérifiez les cartes avant de commencer.',
    actionLabel: 'Confirmer les rôles',
    role: null,
    actionKind: null,
  },
  LOBBY: {
    eyebrow: 'Salon',
    title: 'Salle d’attente',
    instruction: 'Attendez que tous les joueurs soient présents.',
    actionLabel: 'Commencer',
    role: null,
    actionKind: null,
  },
  ROLE_REVEAL: {
    eyebrow: 'Cartes distribuées',
    title: 'Révélation privée',
    instruction: 'Laissez chaque joueur consulter sa carte, puis demandez-lui de verrouiller son téléphone.',
    actionLabel: 'Endormir le village',
    role: null,
    actionKind: null,
  },
  NIGHT_FALL: {
    eyebrow: 'La nuit tombe',
    title: 'Tout le monde dort',
    instruction: 'Annoncez : « Le village s’endort. Baissez les yeux. »',
    actionLabel: 'Appeler le premier rôle',
    role: null,
    actionKind: null,
  },
  NIGHT_CUPID: {
    eyebrow: 'Première nuit',
    title: 'Tour de Cupidon',
    instruction: 'Appelez Cupidon. En attente des deux Amoureux choisis sur son téléphone.',
    actionLabel: 'Valider les Amoureux',
    role: 'cupid',
    actionKind: 'cupid_link',
  },
  NIGHT_SEER: {
    eyebrow: 'La nuit continue',
    title: 'Tour de la Voyante',
    instruction: 'Appelez la Voyante. Elle consulte la carte d’un joueur sur son téléphone.',
    actionLabel: 'Rendormir la Voyante',
    role: 'seer',
    actionKind: 'seer_probe',
  },
  NIGHT_WILD_CHILD: {
    eyebrow: 'Première nuit',
    title: 'Tour de l’Enfant Sauvage',
    instruction: 'Appelez l’Enfant Sauvage. Il choisit son Modèle, dont la survie détermine son camp.',
    actionLabel: 'Valider le Modèle',
    role: 'wild_child',
    actionKind: 'wild_child_model',
  },
  NIGHT_SAVIOR: {
    eyebrow: 'Protection nocturne',
    title: 'Tour du Salvateur',
    instruction: 'Appelez le Salvateur. Il protège une personne différente de celle de la nuit précédente.',
    actionLabel: 'Valider la protection',
    role: 'savior',
    actionKind: 'savior_protect',
  },
  NIGHT_WEREWOLVES: {
    eyebrow: 'La meute veille',
    title: 'Tour des Loups-Garous',
    instruction: 'Appelez les Loups-Garous. Attendez qu’ils désignent ensemble une victime.',
    actionLabel: 'Valider la victime',
    role: 'werewolf',
    actionKind: 'wolf_vote',
  },
  NIGHT_WITCH: {
    eyebrow: 'Dernier appel',
    title: 'Tour de la Sorcière',
    instruction: 'Appelez la Sorcière. Elle peut sauver la victime, utiliser son poison ou passer.',
    actionLabel: 'Terminer la nuit',
    role: 'witch',
    actionKind: 'witch_pass',
  },
  NIGHT_RAVEN: {
    eyebrow: 'Dernier appel',
    title: 'Tour du Corbeau',
    instruction: 'Appelez le Corbeau. Il peut maudire un joueur ou passer : la cible aura deux voix contre elle.',
    actionLabel: 'Terminer la nuit',
    role: 'raven',
    actionKind: 'raven_pass',
  },
  DAWN_RESOLUTION: {
    eyebrow: 'Avant le réveil',
    title: 'Résolution des actions',
    instruction: 'Le village reste endormi pendant le calcul des morts et des protections.',
    actionLabel: 'Calculer les morts',
    role: null,
    actionKind: null,
  },
  DEATH_REVEAL: {
    eyebrow: 'Le jour se lève',
    title: 'Annonce des morts',
    instruction: 'Annoncez lentement les joueurs éliminés. Leurs cartes affichent maintenant « MORT ».',
    actionLabel: 'Poursuivre',
    role: null,
    actionKind: null,
  },
  HUNTER_SHOT: {
    eyebrow: 'Dernier tir',
    title: 'Tour du Chasseur',
    instruction: 'Le Chasseur choisit une dernière cible sur son téléphone.',
    actionLabel: 'Valider le dernier tir',
    role: 'hunter',
    actionKind: 'hunter_shoot',
  },
  DAY_DEBATE: {
    eyebrow: 'Tous les survivants',
    title: 'Débat du village',
    instruction: 'Le village se réveille. Lancez les débats, les accusations et les défenses.',
    actionLabel: 'Ouvrir le vote',
    role: 'all',
    actionKind: null,
  },
  VOTE: {
    eyebrow: 'Le village vote',
    title: 'Vote en cours',
    instruction: 'Demandez à chaque survivant de voter sur son téléphone. Suivez les choix ci-dessous.',
    actionLabel: 'Fermer le vote',
    role: 'all',
    actionKind: 'day_vote',
  },
  VOTE_RESOLUTION: {
    eyebrow: 'Urne fermée',
    title: 'Résultat du vote',
    instruction: 'Annoncez le résultat. En cas d’égalité, choisissez la cible à départager.',
    actionLabel: 'Appliquer le vote',
    role: null,
    actionKind: null,
  },
  VICTORY_CHECK: {
    eyebrow: 'Contrôle',
    title: 'Vérification de victoire',
    instruction: 'Calcul automatique des conditions de victoire.',
    actionLabel: 'Continuer',
    role: null,
    actionKind: null,
  },
  GAME_OVER: {
    eyebrow: 'La partie est terminée',
    title: 'Victoire',
    instruction: 'Annoncez le camp victorieux et révélez les cartes autour de la table.',
    actionLabel: 'Partie terminée',
    role: null,
    actionKind: null,
  },
};
