<div align="center">

<img src="apps/web/public/favicon.svg" width="88" alt="">

# Cleandeski

**Um time inteiro para quem desenvolve sozinha.**<br>
Você traz a ideia e toma as decisões. O time cuida do caminho até o código pronto para revisar.

[Como funciona](#como-funciona) · [O que você encontra](#o-que-você-encontra) · [Experimentar](#experimentar)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/imagens/mesa-escuro.png">
  <img src=".github/imagens/mesa-claro.png" alt="A Mesa: quatro colunas, Refinar, Plano, Construção e Teste, com as tarefas em folhas de papel, o backlog em cima e a gaveta embaixo">
</picture>

</div>

## Por que existe

Quem trabalha sozinha faz o papel de todo mundo: entende o problema, planeja, constrói e revisa. As ideias se acumulam, e falta alguém para perguntar “e se?” antes de o código começar.

O Cleandeski coloca quatro agentes de IA nesses papéis e organiza o trabalho numa mesa. Você vê o que está andando, o que espera por você e o que pode ficar para depois.

| Quem | O que faz por você |
|---|---|
| **PO** | transforma uma ideia solta numa tarefa clara, e pergunta o que só você sabe |
| **Tech Lead** | estuda o projeto e propõe um plano antes de qualquer mudança |
| **Dev** | constrói o que você aprovou |
| **QA** | testa o resultado no navegador, como quem usa, e aponta o que pode melhorar |

## Como funciona

O time trabalha, e você aparece em **3 momentos**. Em todos, o ritmo é o mesmo: **ler, decidir, seguir.**

### 1 · Refinar: é isso mesmo que você quer?

Escreva só um título, se quiser. O PO devolve a tarefa completa: o problema, as regras e como saber que ficou pronto. Se faltar algo, ele faz no máximo 3 perguntas, com opções para você escolher.

<img src=".github/imagens/refinar.png" alt="A folha do PO, com uma pergunta para responder, as regras e os critérios da tarefa">

### 2 · Aprovar o plano: é por esse caminho?

O Tech Lead mostra o plano em passos curtos. Aprove, mude o texto ou peça um ajuste. É a hora de corrigir a rota, enquanto ainda é barato.

<img src=".github/imagens/plano.png" alt="A folha do plano, com uma pergunta do Tech Lead e os passos do trabalho">

### 3 · Teste: ficou bom?

O Dev constrói e o QA testa, sem precisar de você. No fim, você vê o que passou e o que falhou em cada critério, o que mudou e as sugestões da revisão. Peça ajustes ou leve para o GitHub, como um rascunho para a sua revisão final.

<img src=".github/imagens/teste.png" alt="A folha do teste, com o que o QA revisou, o resultado de cada critério no navegador e o custo da tarefa">

## O que você encontra

- **Uma mesa, e não mais uma lista.** Cada tarefa é uma folha. A cheia espera por você, e a apagada anda sozinha.
- **Um lugar para as ideias.** Tudo o que ainda não começou fica no backlog, até você escolher.
- **Uma gaveta para o que parou.** O que fica 2 dias sem ninguém mexer sai da frente, e volta quando você quiser.
- **Várias tarefas ao mesmo tempo.** Enquanto você decide uma, o time avança em outras.
- **Um projeto que lembra.** As decisões e as regras do projeto ficam num caderno que o time consulta antes de trabalhar.
- **Um começo guiado.** Em um projeto novo, conte o que quer construir e receba uma proposta com as primeiras tarefas.
- **Gasto à vista.** Veja o custo estimado de cada tarefa e defina um limite por dia.
- **Avisos na medida.** Você escolhe o que merece a sua atenção, e quando não quer ser incomodada.

## Você continua no comando

- **O time propõe, e você decide.** Nada vai para o repositório do seu projeto sem um clique seu.
- **O seu trabalho fica separado.** O time constrói numa cópia, sem mexer nos arquivos que você tem abertos.
- **As suas escolhas ficam guardadas.** Dá para rever o que você decidiu em cada tarefa.
- **O time é do seu jeito.** Escolha quem participa e o que cada um recebe e pode fazer.

## Experimentar

O modo de exemplo já vem com tarefas prontas para você mexer. Não precisa de conta e não gasta nada. Com o [Node](https://nodejs.org) instalado, rode no terminal:

```bash
git clone https://github.com/horodeski/cleandeski.git
cd cleandeski
npm install
npm run dev:mock
```

Abra **http://localhost:5317**, e um tour rápido mostra a Mesa.

**Gostou?** Para usar no seu projeto, você precisa do Claude e de um repositório no GitHub. O app guia a configuração na primeira vez, e o [passo a passo](docs/tecnico.md#instalar-e-ligar-ao-seu-projeto) tem os detalhes.

## O que ainda não faz

- Não mostra uma prévia do resultado: para testar antes de enviar, você roda o projeto no seu computador.
- Não sugere tarefas novas a partir do projeto. O time cuida das que você traz.

---

Quer saber como é feito por dentro? Veja a [página técnica](docs/tecnico.md): instalação, permissões dos agentes e arquitetura.
