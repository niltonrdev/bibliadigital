# Bíblia Digital

App simples para Nilton e Tamires lerem o **Novo Testamento** juntos (Bíblia Livre), com progresso compartilhado, marca-texto, comentários, plano diário e busca.

A sincronização usa **Firebase Firestore** (plano Spark gratuito), com cache offline no celular.

## 1. Criar um projeto no Firebase

1. Abra o [Firebase Console](https://console.firebase.google.com/) e crie um projeto (ex.: `bibliadigital`).
2. No projeto, crie um app **Web** e copie o objeto `firebaseConfig`.
3. Ative o **Cloud Firestore** no modo de produção (plano Spark).
4. Em **Firestore Database > Rules**, cole o conteúdo do arquivo `firestore.rules` que está na raiz deste repositório e publique as regras.

Os dados ficam em `couples/{codigoDoCasal}/...` (o código do casal no app é `2508`). As regras só autorizam esse código e as coleções do app.

## 2. Variáveis locais

```bash
cp .env.example .env
```

Preencha com os valores do `firebaseConfig` do app Web:

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`

Não commite o arquivo `.env`. Sem essas variáveis o app ainda abre a Bíblia localmente; só a sincronização entre os dois leitores fica desligada.

O código do casal não é variável de ambiente: na primeira vez, digite `2508` na tela inicial.

## 3. Rodar

```bash
npm install
npm run dev
```

No celular da mesma rede, use o endereço que o Vite mostrar (algo como `http://SEU-IP:5173`). Na primeira vez, o código do casal é `2508`. Depois, escolha Nilton ou Tamires.

No celular: menu do navegador > **Adicionar à tela inicial**.

## 4. GitHub + Vercel

Na [Vercel](https://vercel.com): importe o repositório e cadastre as mesmas variáveis `VITE_FIREBASE_*`. Não coloque chaves de conta de serviço nem o arquivo de credenciais de admin.

## Créditos do texto

[Bíblia Livre](https://sites.google.com/site/biblialivre/) — Creative Commons Atribuição 3.0 Brasil.
