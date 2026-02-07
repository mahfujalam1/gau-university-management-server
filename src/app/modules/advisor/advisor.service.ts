import axios from "axios";
import config from "../../config";
import { GetAllStudentsParams } from "./advisor.interface";

const getAllStudents = async ({
    page,
    perPage,
    roleFilterId,
    noAvatarFallback,
    include = ['last_login', 'avatar_url', 'pronouns', 'email', 'time_zone'],
    searchTerm = "",
    canvasAccessToken,
}: GetAllStudentsParams) => {
    try {
        const params: any = {
            per_page: perPage,
            no_avatar_fallback: noAvatarFallback ? 1 : 0,
            role_filter_id: roleFilterId,
            page: page,
        };

        if (include && include.length > 0) {
            params['include[]'] = include;
        }

        if (searchTerm && searchTerm.trim() !== "") {
            params.search_term = searchTerm;
        }

        const response = await axios.get(`${config.canvas.api_base}/accounts/1/users`, {
            params,
            headers: {
                Authorization: `Bearer ${canvasAccessToken}`,
            },
        });

        return response.data;
    } catch (error: any) {
        console.error("Error fetching students:", error.response?.data || error.message);
        throw new Error(error.response?.data?.message || "Failed to fetch students");
    }
};
export const StudentServices = {
    getAllStudents
}
