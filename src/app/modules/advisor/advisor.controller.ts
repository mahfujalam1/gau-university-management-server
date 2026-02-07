import httpStatus from "http-status";
import catchAsync from "../../utilities/catchAsync";
import sendResponse from "../../utilities/sendResponse";
import { StudentServices } from "./advisor.service";

const getAllStudents = catchAsync(async (req, res, next) => {
    const {
        page,
        perPage,
        roleFilterId,
        noAvatarFallback,
        include = ['last_login', 'avatar_url', 'pronouns', 'email', 'time_zone'],
        searchTerm = "",
        canvasAccessToken
    } = req.query;

    const result = await StudentServices.getAllStudents({
        canvasAccessToken: canvasAccessToken as string,
        page: page ? Number(page) : undefined,
        perPage : perPage ? Number(perPage) : undefined,
        roleFilterId : roleFilterId ? Number(roleFilterId) : undefined,
        noAvatarFallback : noAvatarFallback === 'true' ? true : false,
        include: include as string[],
        searchTerm : searchTerm as string,
    });
    console.log(result)

    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: 'Retrieved students successfully',
        data: result,
    });
});


export const StudentControllers = {
    getAllStudents
}