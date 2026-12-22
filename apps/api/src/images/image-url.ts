/** O endereço de uma imagem guardada, para as respostas da API. */
export const imageUrl = (name: string | null) => name && `/api/v1/images/${name}`;
