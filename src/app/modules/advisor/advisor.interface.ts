export interface GetAllStudentsParams {
    page?: number;
    perPage?: number;
    roleFilterId?: number;
    noAvatarFallback?: boolean;
    include?: string[];
    searchTerm?: string;
    canvasAccessToken: string;
}