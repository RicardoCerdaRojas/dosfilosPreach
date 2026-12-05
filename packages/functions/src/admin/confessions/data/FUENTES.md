# Fuentes de los textos de las confesiones

Los archivos `*.json` de esta carpeta (salvo `creed-*.json`) los genera
`packages/functions/scripts/confesiones/convertirConfesiones.ts`. No se editan a mano.

| Archivo | Fuente | Licencia |
|---|---|---|
| westminster-confession.json, westminster-shorter-catechism.json, westminster-larger-catechism.json, london-baptist-confession-1689.json, baptist-catechism-1693.json, savoy-declaration.json, thirty-nine-articles.json, belgic-confession.json, heidelberg-catechism.json, canons-of-dort.json | [reformed-standards/compendium](https://github.com/reformed-standards/compendium) @ `c2f698ed3dea` | Textos históricos de dominio público; transcripción bajo Apache-2.0 (ver `LICENSE-compendium-Apache-2.0.txt`). Se quitaron las marcas de nota y se conservaron los textos de prueba. |
| scots-confession.json, abstract-of-principles-1858.json | [reformed-standards/compendium](https://github.com/reformed-standards/compendium) @ `c2f698ed3dea` | Igual que las anteriores. La Escocesa es el texto de 1560 con la grafía modernizada (no la traducción de 1959 del *Book of Confessions*, que tiene derechos). |
| westminster-confession-american.json, westminster-larger-catechism-american.json | El texto de 1647 del compendium con los cambios de `scripts/confesiones/revisionAmericana.ts`: las enmiendas de 1788 con el texto de la impresión de Filadelfia de 1789 (archive.org `const00pres`) y los textos de prueba nuevos de Schaff, *The Creeds of Christendom*, vol. 3, 1877 (`creedschristendo03scha`); las variantes de palabra de 1789 que la OPC conserva; y lo que se quitó después (22.3, 24.4, 25.6), cotejado con el texto actual de la OPC | Dominio público (transcripción de 1647 bajo Apache-2.0). Lo posterior a 1789 solo quita frases de 1647 (en 25.6 con la puntuación ajustada); no hay fuente de dominio público en mano que lo verifique, solo el cotejo. El texto de la OPC tiene derechos: se usó para cotejar, nada se copió de él. |
| augsburg-confession.json | [Project Gutenberg #275](https://www.gutenberg.org/ebooks/275) | Dominio público. Solo el texto: sin la marca ni la licencia de Project Gutenberg. |
| creed-*.json | Schaff, *Creeds of Christendom* (CCEL) | Dominio público |

Las declaraciones de Chicago no se cargan: su licencia es «All rights reserved / permission required».
