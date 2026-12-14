import type { Role } from '../../engine/types';

export const ROLE_PRESENTATION: Record<Role, { name: string; icon: string; color: string; description: string }> = {
  werewolf: {
    name: 'Loup-Garou',
    icon: '🐺',
    color: 'text-red-300',
    description: 'Chaque nuit, vous désignez une victime avec la meute. Le jour, restez indétectable.',
  },
  seer: {
    name: 'Voyante',
    icon: '🔮',
    color: 'text-violet-300',
    description: 'Chaque nuit, découvrez secrètement le rôle d’un joueur. Protégez ce savoir.',
  },
  witch: {
    name: 'Sorcière',
    icon: '🧪',
    color: 'text-emerald-300',
    description: 'Vous possédez une potion de vie et une potion de mort, utilisables une seule fois chacune.',
  },
  hunter: {
    name: 'Chasseur',
    icon: '🏹',
    color: 'text-amber-300',
    description: 'Si vous mourez, vous emportez immédiatement un joueur vivant avec vous.',
  },
  cupid: {
    name: 'Cupidon',
    icon: '💘',
    color: 'text-pink-300',
    description: 'À la première nuit, liez deux joueurs. La survie et le destin les uniront.',
  },
  savior: {
    name: 'Salvateur',
    icon: '🛡️',
    color: 'text-cyan-300',
    description: 'Chaque nuit, protégez un joueur de l’attaque des Loups. Vous ne pouvez pas protéger la même personne deux nuits de suite.',
  },
  wild_child: {
    name: 'Enfant Sauvage',
    icon: '🌿',
    color: 'text-lime-300',
    description: 'Choisissez un Modèle à la première nuit. Tant qu’il vit, vous êtes Villageois ; après sa mort, vous rejoignez la meute.',
  },
  raven: {
    name: 'Corbeau',
    icon: '🐦‍⬛',
    color: 'text-slate-300',
    description: 'Chaque nuit, vous pouvez maudire un joueur. Il commencera le vote du lendemain avec deux voix contre lui.',
  },
  villager: {
    name: 'Villageois',
    icon: '🏠',
    color: 'text-slate-200',
    description: 'Écoutez, débattez et votez. Votre parole est votre seule arme contre les Loups.',
  },
};
