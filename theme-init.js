/* © KVES · Coach-Mass-KVES : applique le thème choisi avant l'affichage (évite un flash) ; automatique par défaut (21.11) */
try{var __t=localStorage.getItem("coach-masse-theme");if(__t==="dark"||__t==="light")document.documentElement.setAttribute("data-theme",__t);else document.documentElement.removeAttribute("data-theme")}catch(e){document.documentElement.removeAttribute("data-theme")}
