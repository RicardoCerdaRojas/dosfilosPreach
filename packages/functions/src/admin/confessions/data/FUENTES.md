# Fuentes de los textos de las confesiones

Los archivos `*.json` de esta carpeta (salvo `creed-*.json`) los genera
`packages/functions/scripts/confesiones/convertirConfesiones.ts`. No se editan a mano.

| Archivo | Fuente | Licencia |
|---|---|---|
| westminster-*.json, london-baptist-confession-1689.json, baptist-catechism-1693.json, savoy-declaration.json, thirty-nine-articles.json, belgic-confession.json, heidelberg-catechism.json, canons-of-dort.json | [reformed-standards/compendium](https://github.com/reformed-standards/compendium) @ `c2f698ed3dea` | Textos históricos de dominio público; transcripción bajo Apache-2.0 (ver `LICENSE-compendium-Apache-2.0.txt`). Se quitaron las marcas de nota y se conservaron los textos de prueba. |
| augsburg-confession.json | [Project Gutenberg #275](https://www.gutenberg.org/ebooks/275) | Dominio público. Solo el texto: sin la marca ni la licencia de Project Gutenberg. |
| creed-*.json | Schaff, *Creeds of Christendom* (CCEL) | Dominio público |

Las declaraciones de Chicago no se cargan: su licencia es «All rights reserved / permission required».
